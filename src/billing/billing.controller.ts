import {
  Body, Controller, Delete, Get, Headers, Param, Patch, Post, Query,
  Req, UnauthorizedException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { ListingPlanService } from './listing-plan.service.js';
import { PricingService } from '../admin/pricing.service.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { PayInvoiceMpesaDto, PayMpesaDto, PaypalConfirmDto } from './dto/link-method.dto.js';
import { BillingService } from './billing.service.js';
import { InvoicesService } from './invoices.service.js';
import { AgentFeeService } from './agent-fee.service.js';
import { ListingFeeService } from './listing-fee.service.js';
import { PaystackService } from './paystack.service.js';

@ApiTags('Billing')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(
    private readonly service: BillingService,
    private readonly paystack: PaystackService,
    private readonly listingFees: ListingFeeService,
    private readonly agentFees: AgentFeeService,
    private readonly invoices: InvoicesService,
    private readonly listingPlans: ListingPlanService,
    private readonly pricing: PricingService,
  ) {}

  // ─── Invoices & receipts ────────────────────────────────────────────────

  /** Public: listing-fee plans and prices, for quoting in the listing wizard. */
  @Public()
  @Get('listing-plans')
  publicListingPlans() {
    return this.listingPlans.config();
  }

  @Get('invoices')
  @ApiOperation({ summary: 'Invoices and receipts for the signed-in account' })
  myInvoices(@CurrentUser() user: { id: string }) {
    return this.invoices.listMine(user.id);
  }

  @Get('invoices/all')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: every invoice, filterable by status, kind or search' })
  allInvoices(@Query() query: { status?: string; kind?: string; q?: string }) {
    return this.invoices.listAll(query);
  }

  @Get('invoices/:id')
  @ApiOperation({ summary: 'One invoice. Non-admins only see their own.' })
  invoice(@Param('id') id: string, @CurrentUser() user: { id: string; role: UserRole }) {
    return this.invoices.getOne(id, user.role === UserRole.ADMIN ? undefined : user.id);
  }

  @Post('invoices/dispatch')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Admin: release invoices falling due within the lead window and '
      + 'flag overdue ones. Runs daily; this forces it.',
  })
  dispatchInvoices() {
    return this.invoices.dispatchDue();
  }

  @Post('invoices/:id/pay')
  @ApiOperation({
    summary: 'Start payment for one of your unpaid invoices — returns a '
      + 'Paystack checkout URL. Card details never reach this API.',
  })
  payInvoice(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.invoices.startPayment(id, user.id);
  }

  @Post('invoices/:id/confirm')
  @ApiOperation({
    summary: 'Confirm an invoice payment on return from Paystack. Idempotent — '
      + 'the webhook settles it too, whichever arrives first.',
  })
  confirmInvoice(
    @Param('id') id: string,
    @Body('reference') reference: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.invoices.settleFromPaystack(id, reference, user.id);
  }

  @Post('invoices/:id/pay-mpesa')
  @ApiOperation({
    summary: 'Send an M-Pesa STK push for one of your unpaid invoices. Restricted '
      + 'to KES invoices under the Safaricom transaction limit.',
  })
  payInvoiceMpesa(
    @Param('id') id: string,
    @Body() dto: PayInvoiceMpesaDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.invoices.startMpesaPayment(id, user.id, dto.phone);
  }

  @Post('invoices/:id/remind')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Admin: chase an unpaid invoice. The reminder carries a '
      + 'termination warning dated five days out.',
  })
  remind(@Param('id') id: string) {
    return this.invoices.sendReminder(id);
  }

  // ─── Listing-fee billing runs (admin) ───────────────────────────────────

  @Get('listing-fees/:period')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: what a billing period collected (period as YYYY-MM)' })
  feeReport(@Param('period') period: string) {
    return this.listingFees.periodReport(period);
  }

  @Post('listing-fees/:period/run')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Admin: run listing-fee collection for a period. Idempotent — '
      + 'developers already charged for the period are skipped.',
  })
  runFees(@Param('period') period: string) {
    return this.listingFees.runForPeriod(period);
  }

  // ─── Agent listing fees ─────────────────────────────────────────────────

  @Get('agent-fees/report/:period')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: what an agent-fee period collected (period as YYYY-MM)' })
  agentFeeReport(@Param('period') period: string) {
    return this.agentFees.periodReport(period);
  }

  @Get('free-account')
  @ApiOperation({ summary: 'Whether the signed-in account is free (no charges except production), and until when' })
  async myFreeAccount(@CurrentUser() user: { id: string }) {
    return { freeAccount: await this.pricing.freeAccount(user.id) };
  }

  @Get('agent-fees/mine')
  @Roles(UserRole.AGENT)
  @ApiOperation({
    summary: 'Agent: my billing history and what the next charge will be, '
      + 'including whether I am still inside the free window',
  })
  myAgentFees(@CurrentUser() user: { id: string }) {
    return this.agentFees.historyForAgent(user.id);
  }

  @Post('agent-fees/:period/retry')
  @Roles(UserRole.AGENT)
  @ApiOperation({
    summary: 'Agent: retry a failed listing-fee charge on your linked card, right now.',
  })
  retryAgentFee(@Param('period') period: string, @CurrentUser() user: { id: string }) {
    return this.agentFees.retryMyFee(user.id, period);
  }

  @Post('agent-fees/:period/pay-mpesa')
  @Roles(UserRole.AGENT)
  @ApiOperation({
    summary: 'Agent: pay your own listing fee for a period via M-Pesa STK push. '
      + 'Fees are KES already, so no conversion applies.',
  })
  payAgentFeeMpesa(
    @Param('period') period: string,
    @Body() dto: PayInvoiceMpesaDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.agentFees.payFeeMpesa(user.id, period, dto.phone);
  }

  @Post('agent-fees/:period/run')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Admin: run agent fee collection for a period. Idempotent — '
      + 'agents already charged or skipped for the period are left alone.',
  })
  runAgentFees(@Param('period') period: string) {
    return this.agentFees.runForPeriod(period);
  }

  @Post('agent-fees/enforce-grace')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Admin: hide agents whose grace period has expired. Runs daily '
      + 'on a schedule; this is the manual trigger.',
  })
  enforceAgentGrace() {
    return this.agentFees.enforceGracePeriod();
  }

  @Get('summary')
  @Roles(UserRole.DEVELOPER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Developer: billing summary — listing fees, production orders, payments' })
  summary(@CurrentUser() user: { id: string }) {
    return this.service.summary(user.id);
  }

  // ─── Payment methods ────────────────────────────────────────────────────

  @Get('methods')
  @ApiOperation({ summary: 'List linked payment methods' })
  listMethods(@CurrentUser() user: { id: string }) {
    return this.service.listMethods(user.id);
  }

  @Public()
  @Post('paystack/webhook')
  @ApiOperation({ summary: 'Paystack webhook — signature-verified, no auth' })
  async paystackWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-paystack-signature') signature: string,
  ) {
    const raw = req.rawBody;
    if (!raw || !this.paystack.verifyWebhook(raw, signature ?? '')) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
    // Always 200 once the signature checks out. Paystack retries on anything
    // else, and a retry storm over an event we cannot process helps nobody.
    await this.service.handlePaystackEvent(req.body as { event: string; data: Record<string, unknown> });
    return { received: true };
  }

  @Post('methods/paystack/start')
  @ApiOperation({ summary: 'Start card linking — returns Paystack checkout URL (card data never reaches this API)' })
  paystackStart(@CurrentUser() user: { id: string }) {
    return this.service.startPaystackCardLink(user.id);
  }

  @Post('methods/paystack/confirm')
  @ApiOperation({ summary: 'Confirm a Paystack card link and store the reusable authorization' })
  paystackConfirm(
    @CurrentUser() user: { id: string },
    @Body('reference') reference: string,
  ) {
    return this.service.confirmPaystackCardLink(user.id, reference);
  }

  @Post('methods/paypal/start')
  @ApiOperation({ summary: 'Start PayPal linking — returns the approval URL (billing agreement for automatic monthly billing)' })
  paypalStart(@CurrentUser() user: { id: string }) {
    return this.service.paypalStart(user.id);
  }

  @Post('methods/paypal/confirm')
  @ApiOperation({ summary: 'Confirm the approved PayPal agreement token and vault it' })
  paypalConfirm(@CurrentUser() user: { id: string }, @Body() dto: PaypalConfirmDto) {
    return this.service.paypalConfirm(user.id, dto.token);
  }

  @Post('pay/mpesa')
  @Roles(UserRole.DEVELOPER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Pay pending bills via M-Pesa STK push (amount in USD, charged in KES)' })
  payMpesa(@CurrentUser() user: { id: string }, @Body() dto: PayMpesaDto) {
    return this.service.payWithMpesa(user.id, dto);
  }

  @Public()
  @Post('mpesa/callback')
  @ApiOperation({ summary: 'Safaricom Daraja STK push result callback (only when no callback token is configured)' })
  mpesaCallback(@Body() body: unknown) {
    return this.service.mpesaCallback(body, undefined);
  }

  @Public()
  @Post('mpesa/callback/:token')
  @ApiOperation({ summary: 'Safaricom Daraja STK push result callback' })
  mpesaCallbackWithToken(@Param('token') token: string, @Body() body: unknown) {
    return this.service.mpesaCallback(body, token);
  }

  @Patch('methods/:id/default')
  @ApiOperation({ summary: 'Make a linked method the default' })
  setDefault(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.service.setDefault(user.id, id);
  }

  @Delete('methods/:id')
  @ApiOperation({ summary: 'Remove a linked payment method' })
  removeMethod(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.service.removeMethod(user.id, id);
  }
}
