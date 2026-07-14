import { VisitorAbstract } from '../visitor/VisitorAbstract';

export class WingifyContextMapper {
  /**
   * Maps an AB Tasty visitor to a Wingify context object.
   * @param visitor The AB Tasty visitor instance.
   * @returns An object compatible with Wingify's ContextModel.
   */
  public static mapContext(visitor: VisitorAbstract): Record<string, any> {
    return {
      id: visitor.visitorId,
      customVariables: { ...visitor.context }
    };
  }
}
