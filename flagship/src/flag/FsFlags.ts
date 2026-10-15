import { FSFetchStatus } from '../enum/FSFetchStatus';
import { FSFlagStatus } from '../enum/FSFlagStatus';
import { IFSFlagMetadata } from '../types';
import { VisitorDelegate } from '../visitor/index';
import { FSFlagMetadata } from './FSFlagMetadata';
import { IFSFlag } from './IFSFlag';
import { forceVariation } from './forceVariation';
import { logWarning } from '../utils/utils';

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
    type ReturnValue = T extends null ? unknown : T;
    let variableKey: string | undefined;
    let defaultValue: T;
    let visitorExposed = true;

    // Wingify-style signature: getValue(variableKey, defaultValue, visitorExposed?).
    // An explicit `undefined` second argument keeps the AB Tasty meaning (visitorExposed not set).
    if (typeof arg1 === 'string' && arguments.length >= 2 && typeof arg2 !== 'boolean' && arg2 !== undefined) {
      variableKey = arg1;
      defaultValue = arg2 as T;
      if (typeof arg3 === 'boolean') {
        visitorExposed = arg3;
      }
    } else {
      // AB Tasty signature: getValue(defaultValue, visitorExposed?)
      defaultValue = arg1 as T;
      if (typeof arg2 === 'boolean') {
        visitorExposed = arg2;
      }
    }

    this._defaultValue = defaultValue;
    this.hasGetValueBeenCalled = true;

    if (!this._visitor) {
      return defaultValue as ReturnValue;
    }

    const isWingifyKey = this._visitor.wingifyFlagsData.has(this._key);
    const flagsMap = this.getFlagsMap();
    const flagDTO = flagsMap?.get(this._key);
    const forcedFlagDTO = forceVariation({
      flagDTO,
      config: this._visitor.config,
      visitorVariationState: this._visitor.visitorVariationState
    });

    const flag = forcedFlagDTO || flagDTO;

    this._visitor.sendExposedVariation(flag);

    const value = flag?.value;
    const isObjectValue = value !== null && typeof value === 'object' && !Array.isArray(value);

    // AB Tasty keys, and Wingify features without variables (plain on/off), keep the standard behaviour.
    if (variableKey === undefined && (!isWingifyKey || !isObjectValue)) {
      return this._visitor.getFlagValue({
        key: this._key,
        defaultValue,
        flag,
        visitorExposed
      });
    }

    // The flag value is an object of variables, so the type check against defaultValue is skipped (null default).
    const variables = this._visitor.getFlagValue({
      key: this._key,
      defaultValue: null,
      flag,
      visitorExposed
    });

    if (!isObjectValue || variables === null || typeof variables !== 'object' || Array.isArray(variables)) {
      return defaultValue as ReturnValue;
    }

    const variablesMap = variables as Record<string, unknown>;

    // e.g. visitor.getFlag('checkoutFlow').getValue('cta_text', 'buy-now')
    if (variableKey !== undefined) {
      return (variablesMap[variableKey] ?? defaultValue) as ReturnValue;
    }

    const keys = Object.keys(variablesMap);
    if (keys.length === 1) {
      return variablesMap[keys[0]] as ReturnValue;
    }

    if (keys.length > 1) {
      logWarning(
        this._visitor.config,
        `Wingify feature '${this._key}' contains multiple variables (${keys.join(', ')}). Please specify a variable key using .getValue('variableKey', defaultValue). Returning default value instead.`,
        'FSFlag.getValue'
      );
    }

    return defaultValue as ReturnValue;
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
