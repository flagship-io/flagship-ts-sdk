import { HitAbstract } from '../hit/HitAbstract.ts';
import { Event } from '../hit/Event.ts';
import { Transaction } from '../hit/Transaction.ts';
import { HitType } from '../enum/HitType.ts';
import { IHit } from '../types.ts';
import { logError } from '../utils/utils.ts';
import { VisitorAbstract } from '../visitor/VisitorAbstract.ts';
import { WingifyContextMapper } from './WingifyContextMapper.ts';
import { WingifySdkManager } from './WingifySdkManager.ts';

const WINGIFY_TRANSACTION_EVENT = 'transaction';

export class WingifyHitMapper {
  /**
   * Routes the hit to Wingify trackEvent when the event name belongs to Wingify settings.
   * @returns true if the hit was handled by Wingify (caller should skip AB Tasty sendHit).
   */
  public static async trackIfWingifyEvent(
    visitor: VisitorAbstract,
    sdkManager: WingifySdkManager,
    hit: IHit | HitAbstract
  ): Promise<boolean> {
    const vwoClient = sdkManager.getVwoClient();
    if (!vwoClient) {
      return false;
    }

    const hitType = WingifyHitMapper.getHitType(hit);
    let eventName: string | undefined;

    if (hitType === HitType.EVENT) {
      eventName = WingifyHitMapper.getHitField(hit, 'action');
    } else if (hitType === HitType.TRANSACTION && sdkManager.isWingifyEvent(WINGIFY_TRANSACTION_EVENT)) {
      eventName = WINGIFY_TRANSACTION_EVENT;
    } else {
      return false;
    }

    if (!eventName || !sdkManager.isWingifyEvent(eventName)) {
      return false;
    }

    const wingifyContext = WingifyContextMapper.mapContext(visitor);
    const eventProperties = WingifyHitMapper.buildEventProperties(hit, hitType);

    try {
      await vwoClient.trackEvent(eventName, wingifyContext, eventProperties);
      return true;
    } catch (error) {
      logError(
        visitor.config,
        `Error tracking Wingify event '${eventName}': ${error instanceof Error ? error.message : String(error)}`,
        'WingifyHitMapper'
      );
      return false;
    }
  }

  private static buildEventProperties(hit: IHit | HitAbstract, hitType: string): Record<string, unknown> {
    if (hitType === HitType.EVENT) {
      const properties: Record<string, unknown> = {};
      const category = WingifyHitMapper.getHitField(hit, 'category');
      const label = WingifyHitMapper.getHitField(hit, 'label');
      const value = WingifyHitMapper.getHitField(hit, 'value');

      if (category !== undefined) {
        properties.category = category;
      }
      if (label !== undefined) {
        properties.label = label;
      }
      if (value !== undefined) {
        properties.value = value;
      }
      return properties;
    }

    if (hitType === HitType.TRANSACTION) {
      return {
        transactionId: WingifyHitMapper.getHitField(hit, 'transactionId'),
        affiliation: WingifyHitMapper.getHitField(hit, 'affiliation'),
        totalRevenue: WingifyHitMapper.getHitField(hit, 'totalRevenue'),
        shippingCosts: WingifyHitMapper.getHitField(hit, 'shippingCosts'),
        taxes: WingifyHitMapper.getHitField(hit, 'taxes'),
        currency: WingifyHitMapper.getHitField(hit, 'currency'),
        couponCode: WingifyHitMapper.getHitField(hit, 'couponCode'),
        itemCount: WingifyHitMapper.getHitField(hit, 'itemCount'),
        paymentMethod: WingifyHitMapper.getHitField(hit, 'paymentMethod'),
        shippingMethod: WingifyHitMapper.getHitField(hit, 'shippingMethod')
      };
    }

    return {};
  }

  private static getHitType(hit: IHit | HitAbstract): string {
    const type = (hit as HitAbstract).type ?? (hit as IHit).type;
    return String(type ?? '').toUpperCase();
  }

  private static getHitField(hit: IHit | HitAbstract, field: string): any {
    if (hit instanceof Event || hit instanceof Transaction) {
      return (hit as any)[field];
    }

    const plainHit = hit as Record<string, any>;
    const privateField = plainHit[`_${field}`];
    if (privateField !== undefined) {
      return privateField;
    }

    return plainHit[field];
  }
}
