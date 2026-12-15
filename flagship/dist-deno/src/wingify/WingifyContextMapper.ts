import { VisitorAbstract } from '../visitor/VisitorAbstract.ts';

export class WingifyContextMapper {
  /**
   * Maps an AB Tasty visitor to a Wingify context object.
   * @param visitor The AB Tasty visitor instance.
   * @returns An object compatible with Wingify's ContextModel.
   */
  public static mapContext(visitor: VisitorAbstract): Record<string, any> {
    const vwoContext: Record<string, any> = {
      id: visitor.visitorId,
      customVariables: { ...visitor.context },
      // Wingify treats a missing hasConsented as consented; Flagship treats it as not consented,
      // so always send an explicit value.
      hasConsented: visitor.hasConsented === true
    };

    // 1. Map standard AB Tasty context properties to VWO Context properties
    if (visitor.context?.userAgent) {
      vwoContext.userAgent = String(visitor.context.userAgent);
    }
    if (visitor.context?.ipAddress) {
      vwoContext.ipAddress = String(visitor.context.ipAddress);
    }

    // 2. Map VWO-specific properties from wingifyUserContext
    if (visitor.wingifyUserContext) {
      const {
        bucketingSeed,
        postSegmentationVariables,
        variationTargetingVariables,
        sessionId
      } = visitor.wingifyUserContext;

      if (bucketingSeed !== undefined) {
        vwoContext.bucketingSeed = bucketingSeed;
      }
      if (postSegmentationVariables !== undefined) {
        vwoContext.postSegmentationVariables = postSegmentationVariables;
      }
      if (variationTargetingVariables !== undefined) {
        vwoContext.variationTargetingVariables = variationTargetingVariables;
      }
      if (sessionId !== undefined) {
        vwoContext.sessionId = sessionId;
      }
    }

    return vwoContext;
  }
}
