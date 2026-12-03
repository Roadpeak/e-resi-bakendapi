import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * Which tours a property advertises, worked out from what it actually has.
 *
 * The one place that decides. A building model is both the 3D and the VR tour,
 * so it counts towards each. When the two services each worked this out on
 * their own, deleting a film recounted only the old photo scenes and took the
 * 3D and VR buttons off every property that had a model.
 */
export async function syncTourFlags(prisma: PrismaService, propertyId: string) {
  const [films, scenes3D, scenesVR, models] = await Promise.all([
    prisma.cinematicScene.count({ where: { propertyId } }),
    prisma.tourScene3D.count({ where: { section: { propertyId } } }),
    prisma.tourSceneVR.count({ where: { propertyId } }),
    prisma.digitalTwin.count({ where: { propertyId } }),
  ]);
  await prisma.property.update({
    where: { id: propertyId },
    data: {
      hasCinematicTour: films > 0,
      has3DTour: scenes3D + models > 0,
      hasVRTour: scenesVR + models > 0,
    },
  });
}
