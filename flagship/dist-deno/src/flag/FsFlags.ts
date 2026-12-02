import { FSFetchStatus } from '../enum/FSFetchStatus.ts';
import { FSFlagStatus } from '../enum/FSFlagStatus.ts';
import { IFSFlagMetadata } from '../types.ts';
import { VisitorDelegate } from '../visitor/index.ts';
import { FSFlagMetadata } from './FSFlagMetadata.ts';
import { IFSFlag } from './IFSFlag.ts';
import { forceVariation } from './forceVariation.ts';
import { logWarning } from '../utils/utils.ts';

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
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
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
  // eslint-disable-next-line complexity
  getValue<T>(arg1: string | T, arg2?: boolean | T, arg3: boolean = true): T extends null ? unknown : T {
    type ReturnValue = T extends null ? unknown : T;
    let variableKey: string | undefined;
    let defaultValue: T;
    let visitorExposed = true;

    if (!this._visitor) {
      // Without a visitor there is no Wingify ownership check; keep AB Tasty parsing.
      if (typeof arg1 === 'string' && arguments.length >= 2 && typeof arg2 !== 'boolean' && arg2 !== undefined) {
        defaultValue = arg2 as T;
      } else {
        defaultValue = arg1 as T;
      }
      this._defaultValue = defaultValue;
      this.hasGetValueBeenCalled = true;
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
    const value = flag?.value;
    const isObjectValue = value !== null && typeof value === 'object' && !Array.isArray(value);
    const variablesMap = isObjectValue ? (value as Record<string, unknown>) : undefined;

    // Wingify-style: getValue(variableKey, defaultValue, visitorExposed?).
    // A boolean 2nd arg is ambiguous with AB Tasty getValue(default, visitorExposed).
    // Prefer Wingify when the string is an actual variable key, or a 3rd arg is present.
    // An explicit `undefined` 2nd arg keeps the AB Tasty meaning.
    const isWingifyVariableRead =
      typeof arg1 === 'string' &&
      arguments.length >= 2 &&
      arg2 !== undefined &&
      (
        typeof arg2 !== 'boolean' ||
        arguments.length >= 3 ||
        (isWingifyKey && !!variablesMap && Object.prototype.hasOwnProperty.call(variablesMap, arg1))
      );

    if (isWingifyVariableRead) {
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

    // "" and " " are not variable names. Treat them as a missing name so the caller gets a warning
    // and the default, instead of a silent lookup miss.
    if (isWingifyKey && variableKey !== undefined && variableKey.trim() === '') {
      logWarning(
        this._visitor.config,
        `Wingify feature '${this._key}' was read with an empty variable key. Please specify a variable key using .getValue('variableKey', defaultValue). Returning default value instead.`,
        'FSFlag.getValue'
      );
      return defaultValue as ReturnValue;
    }

    this._visitor.sendExposedVariation(flag);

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

    const resolvedVariables = variables as Record<string, unknown>;

    // e.g. visitor.getFlag('checkoutFlow').getValue('cta_text', 'buy-now')
    if (variableKey !== undefined) {
      return (resolvedVariables[variableKey] ?? defaultValue) as ReturnValue;
    }

    const keys = Object.keys(resolvedVariables);
    if (keys.length === 1) {
      return resolvedVariables[keys[0]] as ReturnValue;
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
