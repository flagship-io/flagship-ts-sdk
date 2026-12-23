import { DefaultStrategy } from '../visitor/DefaultStrategy';
import { FlagDTO, IHit } from '../types';
import { HitAbstract } from '../hit/HitAbstract';
import { PROCESS_SEND_HIT } from '../enum/FlagshipConstant';
import { WingifyDecisionManager } from './WingifyDecisionManager';
import { WingifyHitMapper } from './WingifyHitMapper';

export class WingifyStrategy extends DefaultStrategy {
  /**
   * Overrides sendActivate for Wingify-only mode.
   * Prefer DefaultStrategy path in dual-engine mode (key-aware exposeResult).
   */
  protected async sendActivate(flagDto: FlagDTO, _defaultValue?: unknown): Promise<void> {
    if (this.visitor.wingifyFlagsData?.has(flagDto.key)) {
      const wingifyFlag = this.visitor.wingifyFlagInstances?.get(flagDto.key);
      if (wingifyFlag && typeof wingifyFlag.exposeResult === 'function') {
        await wingifyFlag.exposeResult();
      }
      return;
    }
    // Non-Wingify flags: no-op in WingifyStrategy (AB Tasty activate suppressed in this strategy).
  }

  public async sendHit(hit: IHit | HitAbstract): Promise<void> {
    if (!this.hasTrackingManager(PROCESS_SEND_HIT)) {
      return;
    }

    const wingifyDecisionManager = this.configManager.wingifyDecisionManager as WingifyDecisionManager | undefined;
    const wingifySdkManager = wingifyDecisionManager?.getSdkManager();
    if (wingifySdkManager) {
      await WingifyHitMapper.trackIfWingifyEvent(this.visitor, wingifySdkManager, hit);
    }
  }

  public async sendHits(hits: HitAbstract[] | IHit[]): Promise<void> {
    for (const hit of hits) {
      await this.sendHit(hit as IHit | HitAbstract);
    }
  }
}
