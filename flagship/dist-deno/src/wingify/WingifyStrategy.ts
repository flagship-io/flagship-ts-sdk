import { DefaultStrategy } from '../visitor/DefaultStrategy.ts';
import { FlagDTO, IHit } from '../types.ts';
import { HitAbstract } from '../hit/HitAbstract.ts';
import { PROCESS_SEND_HIT } from '../enum/FlagshipConstant.ts';
import { WingifyDecisionManager } from './WingifyDecisionManager.ts';
import { WingifyHitMapper } from './WingifyHitMapper.ts';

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
