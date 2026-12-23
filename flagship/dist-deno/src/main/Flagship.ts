import { IBucketingConfig } from '../config/IBucketingConfig.ts';
import { IDecisionApiConfig } from '../config/IDecisionApiConfig.ts';
import { IEdgeConfig } from '../config/IEdgeConfig.ts';
import { Visitor } from '../visitor/Visitor.ts';
import { FSSdkStatus } from '../enum/FSSdkStatus.ts';
import { DecisionMode, FlagshipConfig, type IFlagshipConfig, BucketingConfig, DecisionApiConfig } from '../config/index.ts';
import { ConfigManager, IConfigManager } from '../config/ConfigManager.ts';
import { ApiManager } from '../decision/ApiManager.ts';
import { TrackingManager } from '../api/TrackingManager.ts';
import { FlagshipLogManager } from '../utils/FlagshipLogManager.ts';
import { isBrowser, logDebugSprintf, logError, logInfo, logInfoSprintf, logWarning, onDomReady, sprintf, uuidV4 } from '../utils/utils.ts';
import { INITIALIZATION_PARAM_ERROR,
  INITIALIZATION_STARTING,
  NEW_VISITOR_NOT_READY,
  PROCESS_INITIALIZATION,
  PROCESS_NEW_VISITOR,
  SDK_INFO,
  SDK_STARTED_INFO,
  PROCESS_SDK_STATUS,
  SDK_STATUS_CHANGED,
  SAVE_VISITOR_INSTANCE,
  CONSENT_NOT_SPECIFY_WARNING } from '../enum/index.ts';
import { VisitorDelegate } from '../visitor/VisitorDelegate.ts';

import { BucketingManager } from '../decision/BucketingManager.ts';
import { MurmurHash } from '../utils/MurmurHash.ts';
import { DecisionManager } from '../decision/DecisionManager.ts';
import { HttpClient } from '../utils/HttpClient.ts';
import { ABTastyWebSDKPostMessageType, NewVisitor } from '../types.ts';
import { EdgeManager } from '../decision/EdgeManager.ts';
import { EdgeConfig } from '../config/EdgeConfig.ts';
import { VisitorAbstract } from '../visitor/VisitorAbstract.ts';
import { ISdkManager } from './ISdkManager.ts';
import { BucketingSdkManager } from './BucketingSdkManager.ts';
import { EdgeSdkManager } from './EdgeSdkManager.ts';
import { ApiSdkManager } from './ApiSdkManager.ts';
import { ITrackingManager } from '../api/ITrackingManager.ts';
import { EmotionAI } from '../emotionAI/EmotionAI.node.ts';
import { VisitorProfileCache } from '../visitor/VisitorProfileCache.node.ts';
import { ISharedActionTracking } from '../sharedFeature/ISharedActionTracking.ts';
import { DefaultVisitorCache } from '../cache/DefaultVisitorCache.ts';
import { DefaultHitCache } from '../cache/DefaultHitCache.ts';
import { SharedActionTracking } from '../sharedFeature/SharedActionTracking.ts';
import { SdkApi } from '../sdkApi/v1/SdkApi.ts';
import { FlagshipGlobal, VisitorVariationState } from '../type.local.ts';
import { launchQaAssistant as launchQaAssistantMobile } from '../qaAssistant/mobile/index.ts';
import { WingifySdkManager } from '../wingify/WingifySdkManager.ts';
import { WingifyDecisionManager } from '../wingify/WingifyDecisionManager.ts';
import { IWingifyOptions } from '../wingify/IWingifyOptions.ts';

/**
 * The `Flagship` class represents the SDK. It facilitates the initialization process and creation of new visitors
 */
export class Flagship {

  private static _instance: Flagship;
  private _configManager!: IConfigManager;
  private _config!: IFlagshipConfig;
  private _status!: FSSdkStatus;
  private _visitorInstance?: Visitor;
  private instanceId: string;
  private lastInitializationTimestamp!: string;
  private _sdkManager: ISdkManager | undefined;
  /** Serializes overlapping Flagship.start() / initializeSdk passes (e.g. React Strict Mode). */
  private _sdkInitializationTask: Promise<void> = Promise.resolve();
  private static visitorProfile: string | null;
  private static onSaveVisitorProfile: (visitorProfile: string) => void;
  private _sdkApi?: SdkApi;
  private _visitorVariationState: VisitorVariationState;

  private set configManager(value: IConfigManager) {
    this._configManager = value;
  }

  private get configManager(): IConfigManager {
    return this._configManager;
  }

  private constructor() {
    this.instanceId = uuidV4();
    this._status = FSSdkStatus.SDK_NOT_INITIALIZED;

    const extendedFlagship = Flagship as {
      setVisitorProfile?: (value: string | null) => void,
      getVisitorProfile?: () => string | null,
      setOnSaveVisitorProfile?: (value: (visitorProfile: string) => void) => void,
      getOnSaveVisitorProfile?: () => (visitorProfile: string) => void
    };

    extendedFlagship.setVisitorProfile = function (value: string | null): void {
      Flagship.visitorProfile = value;
    };
    extendedFlagship.getVisitorProfile = function (): string | null {
      return Flagship.visitorProfile;
    };
    extendedFlagship.setOnSaveVisitorProfile = function (value: (visitorProfile: string) => void): void {
      Flagship.onSaveVisitorProfile = value;
    };
    extendedFlagship.getOnSaveVisitorProfile = function (): (visitorProfile: string) => void {
      return Flagship.onSaveVisitorProfile;
    };
    this._visitorVariationState = {};
  }

  protected static getInstance(): Flagship {

    if (__fsWebpackIsNode__ || __fsWebpackIsDeno__) {

      const globalScope = globalThis as unknown as FlagshipGlobal;

      globalScope.__flagship_instance__ = globalScope.__flagship_instance__ || new this();
      this._instance = globalScope.__flagship_instance__;
      return globalScope.__flagship_instance__;
    } else{
      if (!this._instance) {
        this._instance = new this();
      }
      return this._instance;
    }
  }

  protected setStatus(status: FSSdkStatus): void {
    if (this._status === status) {
      return;
    }

    this._status = status;
    VisitorAbstract.SdkStatus = status;

    const statusChanged = this.getConfig()?.onSdkStatusChanged;

    logInfoSprintf(this._config, PROCESS_SDK_STATUS, SDK_STATUS_CHANGED, FSSdkStatus[status]);

    if (this.getConfig().decisionMode !== DecisionMode.BUCKETING_EDGE) {
      if (status === FSSdkStatus.SDK_INITIALIZED) {
        this.configManager?.trackingManager?.startBatchingLoop();
      }
      if (status === FSSdkStatus.SDK_NOT_INITIALIZED) {
        this.configManager?.trackingManager?.stopBatchingLoop();
      }
    }

    if (statusChanged) {
      statusChanged(status);
    }
  }

  /**
   * Return current status of Flagship SDK.
   */
  public static getStatus(): FSSdkStatus {
    return this.getInstance()._status;
  }

  /**
   * Return current status of Flagship SDK.
   */
  public getStatus(): FSSdkStatus {
    return this._status;
  }

  /**
   * Return the current config set by the customer and used by the SDK.
   */
  public static getConfig(): IFlagshipConfig {
    return this.getInstance()._config;
  }

  /**
   * Return the current config set by the customer and used by the SDK.
   */
  public getConfig(): IFlagshipConfig {
    return this._config;
  }

  /**
   * Return the last visitor created if isNewInstance key is false. Return undefined otherwise.
   */
  public getVisitor(): Visitor | undefined {
    return this._visitorInstance;
  }

  /**
   * Return the last visitor created if isNewInstance key is false. Return undefined otherwise.
   */
  public static getVisitor(): Visitor | undefined {
    return this.getInstance().getVisitor();
  }

  private buildConfig(config?: IDecisionApiConfig | IBucketingConfig | IEdgeConfig): FlagshipConfig {
    let newConfig: FlagshipConfig;
    switch (config?.decisionMode) {
      case DecisionMode.BUCKETING:
        newConfig = new BucketingConfig(config);
        break;
      case DecisionMode.BUCKETING_EDGE:
        newConfig = new EdgeConfig(config);
        break;
      default:
        newConfig = new DecisionApiConfig(config);
        break;
    }
    return newConfig;
  }

  private createManagers(
    httpClient: HttpClient,
    sdkConfig: IFlagshipConfig,
    trackingManager: ITrackingManager,
    wingifyOptions?: IWingifyOptions
  ): { sdkManager: ISdkManager; decisionManager: DecisionManager; wingifyDecisionManager?: DecisionManager; wingifySdkManager?: ISdkManager } {
    let sdkManager: ISdkManager;
    let wingifySdkManager: ISdkManager | undefined;
    let wingifyDecisionManager: DecisionManager | undefined;

    if (wingifyOptions?.accountId && wingifyOptions?.sdkKey) {
      wingifySdkManager = new WingifySdkManager(wingifyOptions, sdkConfig);
      wingifyDecisionManager = new WingifyDecisionManager({
        httpClient,
        config: sdkConfig,
        trackingManager,
        flagshipInstanceId: this.instanceId,
        sdkManager: wingifySdkManager as WingifySdkManager
      });
    }

    switch (sdkConfig.decisionMode) {
      case DecisionMode.BUCKETING:
        sdkManager = new BucketingSdkManager({
          httpClient,
          sdkConfig,
          trackingManager,
          flagshipInstanceId: this.instanceId
        });
        return {
          sdkManager,
          decisionManager: new BucketingManager({
            httpClient,
            config: sdkConfig,
            murmurHash: new MurmurHash(),
            sdkManager,
            trackingManager,
            flagshipInstanceId: this.instanceId
          }),
          wingifyDecisionManager,
          wingifySdkManager
        };
      case DecisionMode.BUCKETING_EDGE:
        sdkManager = new EdgeSdkManager({
          httpClient,
          sdkConfig,
          trackingManager,
          flagshipInstanceId: this.instanceId
        });
        return {
          sdkManager,
          decisionManager: new EdgeManager({
            httpClient,
            config: sdkConfig,
            murmurHash: new MurmurHash(),
            sdkManager,
            trackingManager,
            flagshipInstanceId: this.instanceId
          }),
          wingifyDecisionManager,
          wingifySdkManager
        };
      default:
        sdkManager = new ApiSdkManager({
          httpClient,
          sdkConfig,
          trackingManager,
          flagshipInstanceId: this.instanceId
        });
        return {
          sdkManager,
          decisionManager: new ApiManager({
            trackingManager,
            httpClient,
            config: sdkConfig,
            flagshipInstanceId: this.instanceId
          }),
          wingifyDecisionManager,
          wingifySdkManager
        };
    }
  }

  private buildSdkApi(sharedActionTracking: ISharedActionTracking, sdkConfig: IFlagshipConfig): void {
    if (__fsWebpackIsBrowser__) {
      this._sdkApi = new SdkApi({ sharedActionTracking });
      window.ABTastyWebSdk = {
        envId: sdkConfig.envId,
        internal: this._sdkApi.getApiV1()
      };
    }
  }

  private sendInitializedPostMessage(): void {
    if (__fsWebpackIsBrowser__) {
      onDomReady(() => {
        window.postMessage({ action: ABTastyWebSDKPostMessageType.AB_TASTY_WEB_SDK_INITIALIZED }, '*');
      });
    }
  }

  private async initializeSdk(sdkConfig: IFlagshipConfig, wingifyOptions?: IWingifyOptions): Promise<void> {
    const runInitializationPass = (): Promise<void> =>
      this.runInitializeSdkPass(sdkConfig, wingifyOptions);

    // Second start() must wait for the first pass and must shut down Wingify before creating another client.
    this._sdkInitializationTask = this._sdkInitializationTask
      .then(runInitializationPass, runInitializationPass);

    return this._sdkInitializationTask;
  }

  private async disposePreviousWingifySdk(): Promise<void> {
    const previousWingifyDecisionManager = this.configManager
      ?.wingifyDecisionManager as WingifyDecisionManager | undefined;
    const previousWingifySdkManager = previousWingifyDecisionManager?.getSdkManager();
    if (previousWingifySdkManager) {
      await previousWingifySdkManager.disposeForReinitialize();
    }
  }

  private ensureSharedActionTracking(sdkConfig: IFlagshipConfig): ISharedActionTracking | undefined {
    let sharedActionTracking = this.configManager?.sharedActionTracking;
    if (__fsWebpackIsBrowser__) {
      if (!sharedActionTracking && isBrowser()) {
        sharedActionTracking = new SharedActionTracking({ sdkConfig });
        this.buildSdkApi(sharedActionTracking, sdkConfig);
      }
    }
    return sharedActionTracking;
  }

  private async initWingifySdkIfPresent(
    sdkConfig: IFlagshipConfig,
    wingifySdkManager?: ISdkManager
  ): Promise<void> {
    // Initialize Wingify SDK separately so that a missing optional peer dependency
    // does not crash the entire AB Tasty SDK initialization.
    if (!wingifySdkManager) {
      return;
    }

    try {
      await wingifySdkManager.initSdk();
    } catch (wingifyError: any) {
      // Log a descriptive warning and disable Wingify gracefully.
      // The AB Tasty SDK will continue to initialize and work normally.
      logWarning(
        sdkConfig,
        `[Flagship SDK] Wingify integration is disabled.\n${wingifyError?.message ?? String(wingifyError)}`,
        'WingifySdkManager'
      );
      // Remove the wingify decision manager so the SDK won't try to call VWO APIs
      this.configManager.wingifyDecisionManager = undefined;
    }
  }

  private async runInitializeSdkPass(
    sdkConfig: IFlagshipConfig,
    wingifyOptions?: IWingifyOptions
  ): Promise<void> {
    this.setStatus(FSSdkStatus.SDK_INITIALIZING);

    await this.disposePreviousWingifySdk();
    this._sdkManager?.resetSdk();

    const sharedActionTracking = this.ensureSharedActionTracking(sdkConfig);

    const httpClient = new HttpClient();
    const trackingManager = this.configManager?.trackingManager || new TrackingManager(httpClient, sdkConfig,
      this.instanceId, sharedActionTracking);

    const { sdkManager, decisionManager, wingifyDecisionManager, wingifySdkManager } = this.createManagers(httpClient, sdkConfig, trackingManager, wingifyOptions);

    this._sdkManager = sdkManager;

    decisionManager.statusChangedCallback(this.setStatus.bind(this));
    decisionManager.flagshipInstanceId = this.instanceId;

    this.configManager = new ConfigManager(sdkConfig, decisionManager, trackingManager, sharedActionTracking);
    if (wingifyDecisionManager) {
      this.configManager.wingifyDecisionManager = wingifyDecisionManager;
    }

    const initPromises: Promise<void>[] = [];
    if (this._sdkManager) {
      initPromises.push(this._sdkManager.initSdk());
    }

    await this.initWingifySdkIfPresent(sdkConfig, wingifySdkManager);

    await Promise.all(initPromises);

    this.setStatus(FSSdkStatus.SDK_INITIALIZED);
  }

  /**
   * Start the flagship SDK, with a custom configuration implementation
   * @param {string} envId : Environment id provided by Flagship.
   * @param {string} apiKey : Secure api key provided by Flagship.
   * @param {IFlagshipConfig} config : (optional) SDK configuration.
   */
  public static async start(
    envId: string,
    apiKey: string,
    config?: IDecisionApiConfig | IBucketingConfig | IEdgeConfig,
    wingifyOptions?: IWingifyOptions
  ): Promise<Flagship> {
    const flagship = this.getInstance();

    const localConfig = flagship.buildConfig(config);

    localConfig.envId = envId;
    localConfig.apiKey = apiKey;

    flagship._config = localConfig;

    // check custom logger
    if (!localConfig.onLog && !localConfig.logManager) {
      localConfig.logManager = new FlagshipLogManager();
    }

    if (!envId || !apiKey) {
      flagship.setStatus(FSSdkStatus.SDK_NOT_INITIALIZED);
      logError(localConfig, INITIALIZATION_PARAM_ERROR, PROCESS_INITIALIZATION);
      return flagship;
    }

    logDebugSprintf(localConfig, PROCESS_INITIALIZATION, INITIALIZATION_STARTING, SDK_INFO.version, localConfig.decisionMode, localConfig);

    if (__fsWebpackIsBrowser__) {
      if (!localConfig.hitCacheImplementation && isBrowser()) {
        localConfig.hitCacheImplementation = new DefaultHitCache();
      }

      if (!localConfig.visitorCacheImplementation && isBrowser()) {
        localConfig.visitorCacheImplementation = new DefaultVisitorCache();
      }
    }

    await flagship.initializeSdk(localConfig, wingifyOptions);

    logInfo(
      localConfig,
      sprintf(SDK_STARTED_INFO, SDK_INFO.version, FSSdkStatus[flagship._status], localConfig.decisionMode),
      PROCESS_INITIALIZATION
    );

    if (__fsWebpackIsBrowser__) {
      import('../qaAssistant/web/index.ts').then((qaAssistant) => {
        qaAssistant.launchQaAssistant(localConfig, flagship._visitorVariationState);
      });
    }

    if (__fsWebpackIsReactNative__) {
      if (localConfig.isQAModeEnabled) {
        launchQaAssistantMobile(localConfig, flagship._visitorVariationState);
      } else{
        flagship._visitorVariationState = {};
      }
    }

    flagship.lastInitializationTimestamp = new Date().toISOString();

    flagship.sendInitializedPostMessage();

    return flagship;
  }

  /**
   * When called, it will batch and send all hits that are in the pool before the application is closed
   */
  public async close(): Promise<void> {
    await Flagship.close();
  }

  /**
   * When called, it will batch and send all hits that are in the pool before the application is closed
   */
  public static async close(): Promise<void> {
    const configManager = this.getInstance().configManager;
    const wingifyDecisionManager = configManager?.wingifyDecisionManager as WingifyDecisionManager | undefined;

    await Promise.all([
      configManager?.trackingManager?.sendBatch(),
      wingifyDecisionManager?.getSdkManager().flushEvents()
    ]);
  }

  /**
   * Creates a new Visitor instance.
   *
   * @param params - The parameters for creating the new Visitor.
   * @returns A new Visitor instance.
   */
  public newVisitor(params: NewVisitor): Visitor {
    return Flagship.newVisitor(params);
  }

  private initializeConfigManager(): void {
    const config = new DecisionApiConfig();
    config.logManager = new FlagshipLogManager();
    const httpClient = new HttpClient();
    const trackingManager = new TrackingManager(httpClient, config);
    const decisionManager = new ApiManager({
      httpClient,
      config,
      trackingManager
    });
    this._config = config;
    this.configManager = new ConfigManager(config, decisionManager, trackingManager);
  }

  /**
   * Creates a new Visitor instance.
   *
   * @param params - The parameters for creating the new Visitor.
   * @returns A new Visitor instance.
   */
  public static newVisitor({ visitorId, context, isAuthenticated, hasConsented, initialCampaigns, initialFlagsData, shouldSaveInstance, onFlagsStatusChanged, wingifyUserContext }: NewVisitor): Visitor {
    const saveInstance = shouldSaveInstance ?? isBrowser();
    const flagship = this.getInstance();

    if (!flagship.configManager) {
      flagship.initializeConfigManager();
      logError(flagship.getConfig(), NEW_VISITOR_NOT_READY, PROCESS_NEW_VISITOR);
    }

    const sdkConfig = flagship.getConfig();
    const configManager = flagship.configManager;

    if (hasConsented === undefined) {
      logWarning(sdkConfig, CONSENT_NOT_SPECIFY_WARNING, PROCESS_NEW_VISITOR);
    }

    const emotionAi = new EmotionAI({
      sdkConfig,
      httpClient: new HttpClient(),
      eAIConfig: flagship._sdkManager?.getEAIConfig()
    });
    const visitorProfileCache = new VisitorProfileCache(sdkConfig);

    VisitorAbstract.SdkStatus = flagship.getStatus();

    const visitorDelegate = new VisitorDelegate({
      visitorId,
      context: context || {},
      isAuthenticated: isAuthenticated ?? false,
      hasConsented: hasConsented ?? false,
      configManager,
      initialCampaigns,
      initialFlagsData,
      onFlagsStatusChanged,
      wingifyUserContext,
      emotionAi,
      visitorProfileCache,
      monitoringData: {
        instanceId: this.getInstance().instanceId,
        lastInitializationTimestamp: this.getInstance().lastInitializationTimestamp,
        initialCampaigns,
        initialFlagsData
      },
      murmurHash: new MurmurHash(),
      visitorVariationState: flagship._visitorVariationState
    });

    if (__fsWebpackIsBrowser__) {
      onDomReady(() => {
        if (isBrowser()) {
          flagship._sdkApi?.setVisitor(visitorDelegate);
          if (configManager.sharedActionTracking) {
            configManager.sharedActionTracking.initialize(visitorDelegate);
          }
        }
      });
    }

    const visitor = new Visitor(visitorDelegate);
    this.getInstance()._visitorInstance = saveInstance ? visitor : undefined;

    if (saveInstance) {
      logDebugSprintf(sdkConfig, PROCESS_NEW_VISITOR, SAVE_VISITOR_INSTANCE, visitor.visitorId);
    }

    if (sdkConfig.fetchNow && sdkConfig.decisionMode !== DecisionMode.BUCKETING_EDGE) {
      visitor.fetchFlags();
    }

    return visitor;
  }
}
