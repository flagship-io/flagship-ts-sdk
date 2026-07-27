import { FSFetchStatus } from '../enum/FSFetchStatus';
import { FSFlagStatus } from '../enum/FSFlagStatus';
import { IFSFlagMetadata } from '../types';
import { VisitorDelegate } from '../visitor/index';
import { FSFlagMetadata } from './FSFlagMetadata';
import { IFSFlag } from './IFSFlag';
import { forceVariation } from './forceVariation';

export class FSFlag implements IFSFlag {
  private _visitor?:VisitorDelegate;
  private _key:string;
  private _defaultValue?:unknown;
  private hasGetValueBeenCalled = false;

  constructor(param: {key:string, visitor?:VisitorDelegate}) {
    const { key, visitor } = param;
    this._key = key;
    this._visitor = visitor;
  }

  private getFlagsMap() {
    if (!this._visitor) return undefined;
    // Wingify-priority: if the key exists in wingifyFlagsData, use it; otherwise fall back to AB Tasty
    return this._visitor.wingifyFlagsData.has(this._key)
      ? this._visitor.wingifyFlagsData
      : this._visitor.flagsData;
  }

  exists():boolean {
    if (!this._visitor) {
      return false;
    }
    const flagsMap = this.getFlagsMap();
    const flagDTO = flagsMap?.get(this._key);
    const forcedFlagDTO = forceVariation({
      flagDTO,
      config: this._visitor.config,
      visitorVariationState: this._visitor.visitorVariationState
    });

    const flag = forcedFlagDTO || flagDTO;

    return !!(flag?.campaignId && flag?.variationId && flag?.variationGroupId);
  }

  get metadata():IFSFlagMetadata {
    if (!this._visitor) {
      return FSFlagMetadata.Empty();
    }

    const flagsMap = this.getFlagsMap();
    const flagDTO = flagsMap?.get(this._key);
    const forcedFlagDTO = forceVariation({
      flagDTO,
      config: this._visitor.config,
      visitorVariationState: this._visitor.visitorVariationState
    });

    return this._visitor.getFlagMetadata({
      key: this._key,
      flag: forcedFlagDTO || flagDTO
    });
  }

  async visitorExposed() : Promise<void> {
    if (!this._visitor) {
      return;
    }

    const flagsMap = this.getFlagsMap();
    const flagDTO = flagsMap?.get(this._key);
    const forcedFlagDTO = forceVariation({
      flagDTO,
      config: this._visitor.config,
      visitorVariationState: this._visitor.visitorVariationState
    });

    return this._visitor.visitorExposed({
      key: this._key,
      flag: forcedFlagDTO || flagDTO,
      defaultValue: this._defaultValue,
      hasGetValueBeenCalled: this.hasGetValueBeenCalled
    });
  }

  getValue<T>(arg1: string | T, arg2?: boolean | T, arg3: boolean = true): T extends null ? unknown : T {
    let variableKey: string | undefined;
    let defaultValue: T;
    let visitorExposed = true;

    // Check if it's the overloaded Wingify-style signature: getValue(variableKey, defaultValue, visitorExposed?)
    if (typeof arg1 === 'string' && arguments.length >= 2 && typeof arg2 !== 'boolean') {
      variableKey = arg1;
      defaultValue = arg2 as T;
      if (typeof arg3 === 'boolean') {
        visitorExposed = arg3;
      }
    } else {
      // Standard AB Tasty signature: getValue(defaultValue, visitorExposed?)
      defaultValue = arg1 as T;
      if (typeof arg2 === 'boolean') {
        visitorExposed = arg2;
      }
    }

    this._defaultValue = defaultValue;
    this.hasGetValueBeenCalled = true;

    if (!this._visitor) {
      return defaultValue as T extends null ? unknown : T;
    }

    const flagsMap = this.getFlagsMap();
    const flagDTO = flagsMap?.get(this._key);
    const forcedFlagDTO = forceVariation({
      flagDTO,
      config: this._visitor.config,
      visitorVariationState: this._visitor.visitorVariationState
    });

    const flag = forcedFlagDTO || flagDTO;

    this._visitor.sendExposedVariation(flag);

    // If the underlying flag is a Wingify Feature Object, we must pass null as the defaultValue to
    // DefaultStrategy to bypass the `hasSameType` strict check. Otherwise it compares the Feature Object
    // against the variable's default value (e.g. string) and wrongly returns the default value.
    const isFeatureObject = flag?.value !== null && typeof flag?.value === 'object' && !Array.isArray(flag?.value);

    let resolvedValue = this._visitor.getFlagValue({
      key: this._key,
      defaultValue: isFeatureObject ? null : defaultValue,
      flag,
      visitorExposed
    });

    // WINGIFY FEATURE RESOLUTION
    // If the resolved value is a JSON object (a Wingify feature with nested variables)
    if (resolvedValue !== null && typeof resolvedValue === 'object' && !Array.isArray(resolvedValue)) {
      if (variableKey) {
        // Method B Override: visitor.getFlag('checkoutFlow').getValue('cta_text', 'buy-now')
        return (resolvedValue as any)[variableKey] ?? defaultValue;
      } else {
        // Only 1 argument was passed (defaultValue), meaning no specific variableKey was requested.
        const keys = Object.keys(resolvedValue);
        
        if (keys.length > 1) {
          // If the feature has multiple variables, log a warning and return the fallback.
          if (this._visitor?.config?.logManager) {
            this._visitor.config.logManager.warning(
              `Wingify feature '${this._key}' contains multiple variables (${keys.join(', ')}). Please specify a variable key using .getValue('variableKey', defaultValue). Returning default value instead.`,
              'FSFlag.getValue'
            );
          }
          return defaultValue as T extends null ? unknown : T;
        } else if (keys.length === 1) {
          // If it only has 1 variable, safely return it to ensure a frictionless experience.
          return (resolvedValue as any)[keys[0]];
        }
        
        // If the Wingify object is completely empty, just return the default value.
        return defaultValue as T extends null ? unknown : T;
      }
    }

    return resolvedValue as T extends null ? unknown : T;
  }

  get status(): FSFlagStatus {
    if (this._visitor?.flagsStatus?.status === FSFetchStatus.PANIC) {
      return FSFlagStatus.PANIC;
    }
    if (!this.exists()) {
      return FSFlagStatus.NOT_FOUND;
    }
    if (this._visitor?.flagsStatus?.status === FSFetchStatus.FETCH_REQUIRED || this._visitor?.flagsStatus?.status === FSFetchStatus.FETCHING) {
      return FSFlagStatus.FETCH_REQUIRED;
    }

    return FSFlagStatus.FETCHED;
  }
}
