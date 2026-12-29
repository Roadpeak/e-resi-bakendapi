import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

// Prisma 7 requires a driver adapter — the built-in binary engine was removed.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);

const prismaInstance = new PrismaClient({
  adapter,
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await prismaInstance.$connect();
  }

  async onModuleDestroy() {
    await prismaInstance.$disconnect();
  }

  get $connect() { return prismaInstance.$connect.bind(prismaInstance); }
  get $disconnect() { return prismaInstance.$disconnect.bind(prismaInstance); }
  get $transaction() { return prismaInstance.$transaction.bind(prismaInstance); }
  get $executeRaw() { return prismaInstance.$executeRaw.bind(prismaInstance); }
  get $queryRaw() { return prismaInstance.$queryRaw.bind(prismaInstance); }

  // Model accessors
  get user() { return prismaInstance.user; }
  get developerProfile() { return prismaInstance.developerProfile; }
  get property() { return prismaInstance.property; }
  get unit() { return prismaInstance.unit; }
  get unitType() { return prismaInstance.unitType; }
  get rentListing() { return prismaInstance.rentListing; }
  get deletedListing() { return prismaInstance.deletedListing; }
  get exchangeCampaign() { return prismaInstance.exchangeCampaign; }
  get exchangePartner() { return prismaInstance.exchangePartner; }
  get exchangeApiKey() { return prismaInstance.exchangeApiKey; }
  get exchangeParticipation() { return prismaInstance.exchangeParticipation; }
  get exchangeLead() { return prismaInstance.exchangeLead; }
  get exchangeProspect() { return prismaInstance.exchangeProspect; }
  get exchangeSale() { return prismaInstance.exchangeSale; }
  get exchangePayout() { return prismaInstance.exchangePayout; }
  get ledgerTxn() { return prismaInstance.ledgerTxn; }
  get ledgerEntry() { return prismaInstance.ledgerEntry; }
  get exchangeEvent() { return prismaInstance.exchangeEvent; }
  get rentUnit() { return prismaInstance.rentUnit; }
  get mediaAsset() { return prismaInstance.mediaAsset; }
  get cinematicScene() { return prismaInstance.cinematicScene; }
  get tourSection3D() { return prismaInstance.tourSection3D; }
  get digitalTwin() { return prismaInstance.digitalTwin; }
  get twinWaypoint() { return prismaInstance.twinWaypoint; }
  get twinTag() { return prismaInstance.twinTag; }
  get tourScene3D() { return prismaInstance.tourScene3D; }
  get tourSceneVR() { return prismaInstance.tourSceneVR; }
  get floorPlan() { return prismaInstance.floorPlan; }
  get amenity() { return prismaInstance.amenity; }
  get constructionUpdate() { return prismaInstance.constructionUpdate; }
  get inquiry() { return prismaInstance.inquiry; }
  get inquiryReply() { return prismaInstance.inquiryReply; }
  get booking() { return prismaInstance.booking; }
  get reservation() { return prismaInstance.reservation; }
  get document() { return prismaInstance.document; }
  get savedProperty() { return prismaInstance.savedProperty; }
  get agentSiteTemplate() { return prismaInstance.agentSiteTemplate; }
  get agentTemplateUnlock() { return prismaInstance.agentTemplateUnlock; }
  get agentSiteItem() { return prismaInstance.agentSiteItem; }
  get agentSiteLead() { return prismaInstance.agentSiteLead; }
  get notification() { return prismaInstance.notification; }
  get analyticsEvent() { return prismaInstance.analyticsEvent; }
  get siteVisit() { return prismaInstance.siteVisit; }
  get payment() { return prismaInstance.payment; }
  get linkedPaymentMethod() { return prismaInstance.linkedPaymentMethod; }
  get conversation() { return prismaInstance.conversation; }
  get chatMessage() { return prismaInstance.chatMessage; }
  get supportThread() { return prismaInstance.supportThread; }
  get supportMessage() { return prismaInstance.supportMessage; }
  get productionTier() { return prismaInstance.productionTier; }
  get auditLog() { return prismaInstance.auditLog; }
  get pricingPlan() { return prismaInstance.pricingPlan; }
  get serviceCatalogItem() { return prismaInstance.serviceCatalogItem; }
  get servicePriceOverride() { return prismaInstance.servicePriceOverride; }
  get agentProfile() { return prismaInstance.agentProfile; }
  get agentReview() { return prismaInstance.agentReview; }
  get agentFeeRun() { return prismaInstance.agentFeeRun; }
  get agentPartnership() { return prismaInstance.agentPartnership; }
  get propertyAssignment() { return prismaInstance.propertyAssignment; }
  get partnershipDocument() { return prismaInstance.partnershipDocument; }
  get deal() { return prismaInstance.deal; }
  get dealEvent() { return prismaInstance.dealEvent; }
  get clientRoom() { return prismaInstance.clientRoom; }
  get clientRoomItem() { return prismaInstance.clientRoomItem; }
  get clientRoomView() { return prismaInstance.clientRoomView; }
  get mandate() { return prismaInstance.mandate; }
  get unitOwnership() { return prismaInstance.unitOwnership; }
  get neighborhood() { return prismaInstance.neighborhood; }
  get developerStaff() { return prismaInstance.developerStaff; }
  get developerLead() { return prismaInstance.developerLead; }
  get staffActivity() { return prismaInstance.staffActivity; }
  get lettingEngagement() { return prismaInstance.lettingEngagement; }
  get mandateRequest() { return prismaInstance.mandateRequest; }
  get platformSetting() { return prismaInstance.platformSetting; }
  get listingFeeRun() { return prismaInstance.listingFeeRun; }
  get invoice() { return prismaInstance.invoice; }
  get receipt() { return prismaInstance.receipt; }
  get productionOrder() { return prismaInstance.productionOrder; }
  get partnerInvite() { return prismaInstance.partnerInvite; }
  get partnerInviteEmail() { return prismaInstance.partnerInviteEmail; }
  get reel() { return prismaInstance.reel; }
  get interestSignal() { return prismaInstance.interestSignal; }
  get audioGuide() { return prismaInstance.audioGuide; }
  get reelLike() { return prismaInstance.reelLike; }
  get reelComment() { return prismaInstance.reelComment; }
  get reelView() { return prismaInstance.reelView; }
  get serviceRequest() { return prismaInstance.serviceRequest; }
  get serviceRequestEvent() { return prismaInstance.serviceRequestEvent; }
  get managedListing() { return prismaInstance.managedListing; }
  get managedListingEmail() { return prismaInstance.managedListingEmail; }
  get adminMember() { return prismaInstance.adminMember; }
  get marketingContact() { return prismaInstance.marketingContact; }
  get emailSuppression() { return prismaInstance.emailSuppression; }
  get emailTemplate() { return prismaInstance.emailTemplate; }
  get emailCampaign() { return prismaInstance.emailCampaign; }
  get emailRecipient() { return prismaInstance.emailRecipient; }
  get emailAutomation() { return prismaInstance.emailAutomation; }
  get automationSend() { return prismaInstance.automationSend; }
  get advisorConversation() { return prismaInstance.advisorConversation; }
  get advisorTurn() { return prismaInstance.advisorTurn; }
  get advisorGuide() { return prismaInstance.advisorGuide; }
  get advisorAnswer() { return prismaInstance.advisorAnswer; }
  get appRelease() { return prismaInstance.appRelease; }
  get appEvent() { return prismaInstance.appEvent; }
  get translation() { return prismaInstance.translation; }
}
