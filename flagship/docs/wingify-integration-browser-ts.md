# Wingify integration — Browser (TypeScript)

Use AB Tasty (Flagship) and Wingify Feature Management from a **single SDK API** in the browser.

Your app keeps calling Flagship methods (`start`, `newVisitor`, `fetchFlags`, `getFlag`, `sendHit`). When Wingify is enabled, Wingify feature keys and metrics are routed to Wingify automatically.

> For Node.js / server-side TypeScript, see [wingify-integration-node-ts.md](./wingify-integration-node-ts.md).

---

## Install

```bash
npm install @flagship.io/js-sdk wingify-fme-node-sdk
# or
yarn add @flagship.io/js-sdk wingify-fme-node-sdk
```

`wingify-fme-node-sdk` is required only if you pass `wingifyOptions` to `Flagship.start()`.

Use **wingify-fme-node-sdk `^1.85.0` or newer** (needs `WingifyClient.fetchFlags()` for Flagship flag sync).

---

## Initialize (dual start)

```ts
import { Flagship, DecisionMode } from '@flagship.io/js-sdk'

await Flagship.start(
  '<ENV_ID>',
  '<API_KEY>',
  {
    decisionMode: DecisionMode.DECISION_API,
    fetchNow: false
  },
  {
    accountId: '<WINGIFY_ACCOUNT_ID>',
    sdkKey: '<WINGIFY_SDK_KEY>',
    pollInterval: 600000
    // Other Wingify init options are supported (logger, storage, gatewayService, …)
  }
)
```

| Argument | Required | Description |
| --- | --- | --- |
| `envId` | Yes | AB Tasty environment ID |
| `apiKey` | Yes | AB Tasty API key |
| `config` | No | Standard Flagship config |
| `wingifyOptions` | No | Enables Wingify. Requires `accountId` and `sdkKey` |

Without the 4th argument, the SDK is AB Tasty–only. If Wingify fails to initialize, AB Tasty continues to work.

---

## Create a visitor

```ts
const visitor = Flagship.newVisitor({
  visitorId: 'user-123',
  hasConsented: true,
  context: {
    plan: 'pro',
    userAgent: navigator.userAgent
  },
  wingifyUserContext: {
    bucketingSeed: 'company-abc',
    sessionId: 4242,
    postSegmentationVariables: ['plan'],
    variationTargetingVariables: { plan: 'pro' }
  }
})
```

| You pass | Used as |
| --- | --- |
| `visitorId` | Visitor id for both SDKs |
| `hasConsented` | Consent for both SDKs |
| `context` | Shared attributes (Wingify custom variables) |
| `context.userAgent` | Wingify `userAgent` |
| `wingifyUserContext.bucketingSeed` | Stable bucketing |
| `wingifyUserContext.sessionId` | Wingify session id |
| `wingifyUserContext.postSegmentationVariables` | `context` keys used for post-segmentation |
| `wingifyUserContext.variationTargetingVariables` | Extra Wingify targeting variables |

---

## Fetch flags

```ts
await visitor.fetchFlags()
```

Fetches AB Tasty and Wingify together. Fetch alone does **not** send a Wingify impression.

If the same key exists on both platforms, the **Wingify** value is returned.

---

## Read flag values

### AB Tasty

```ts
const color = visitor.getFlag('btn_color').getValue('blue')
const colorNoExpose = visitor.getFlag('btn_color').getValue('blue', false)
```

### Wingify — named variables

```ts
const cta = visitor.getFlag('checkoutFlow').getValue('cta', 'Buy now')
const discount = visitor.getFlag('checkoutFlow').getValue('discount', 0, false)
```

### Wingify — single variable

```ts
const value = visitor.getFlag('singleFeature').getValue('fallback', false)
```

### Wingify — toggle (no variables)

```ts
const enabled = visitor.getFlag('myToggle').getValue(false)
```

### Exposure

`visitorExposed` defaults to `true`. Pass `false` to read without sending an impression.

```ts
const preview = visitor.getFlag('checkoutFlow').getValue('cta', 'Buy now', false)
await visitor.getFlag('checkoutFlow').visitorExposed()
```

`visitorExposed()` only works after a successful `getValue` on that flag.

---

## Track events

If `action` matches a Wingify metric name, the hit goes to Wingify; otherwise to AB Tasty.

```ts
import { EventCategory, Event } from '@flagship.io/js-sdk'

await visitor.sendHit(
  new Event({
    category: EventCategory.ACTION_TRACKING,
    action: 'checkout_clicked',
    value: 1
  })
)
```

---

## Consent

```ts
const visitor = Flagship.newVisitor({
  visitorId: 'user-123',
  hasConsented: false,
  context: { plan: 'pro' }
})

await visitor.fetchFlags()

visitor.setConsent(true)
await visitor.fetchFlags()
```

---

## Full browser example

```ts
import { Flagship, DecisionMode, EventCategory, Event } from '@flagship.io/js-sdk'

await Flagship.start(
  '<ENV_ID>',
  '<API_KEY>',
  { decisionMode: DecisionMode.DECISION_API, fetchNow: false },
  {
    accountId: '<WINGIFY_ACCOUNT_ID>',
    sdkKey: '<WINGIFY_SDK_KEY>'
  }
)

const visitor = Flagship.newVisitor({
  visitorId: 'web_user_001',
  hasConsented: true,
  context: {
    plan: 'pro',
    userAgent: navigator.userAgent
  },
  wingifyUserContext: {
    bucketingSeed: 'company-abc',
    postSegmentationVariables: ['plan']
  }
})

await visitor.fetchFlags()

const btnColor = visitor.getFlag('btn_color').getValue('blue')
const cta = visitor.getFlag('checkoutFlow').getValue('cta', 'Buy now')

document.getElementById('cta')!.textContent = cta
;(document.getElementById('cta') as HTMLButtonElement).onclick = async () => {
  await visitor.sendHit(
    new Event({
      category: EventCategory.ACTION_TRACKING,
      action: 'checkout_clicked',
      value: 1
    })
  )
}
```

---

## API summary

| Step | API |
| --- | --- |
| Start | `Flagship.start(envId, apiKey, config, wingifyOptions)` |
| Visitor | `Flagship.newVisitor({ visitorId, hasConsented, context, wingifyUserContext? })` |
| Fetch | `await visitor.fetchFlags()` |
| AB Tasty value | `visitor.getFlag(key).getValue(defaultValue, visitorExposed?)` |
| Wingify variable | `visitor.getFlag(featureKey).getValue(variableKey, defaultValue, visitorExposed?)` |
| Expose later | `await visitor.getFlag(key).visitorExposed()` |
| Track | `await visitor.sendHit(...)` |
