# Wingify integration — Node.js (TypeScript)

Use AB Tasty (Flagship) and Wingify Feature Management from a **single SDK API** on the server.

Your service keeps calling Flagship methods (`start`, `newVisitor`, `fetchFlags`, `getFlag`, `sendHit`). When Wingify is enabled, Wingify feature keys and metrics are routed to Wingify automatically.

> For browser TypeScript, see [wingify-integration-browser-ts.md](./wingify-integration-browser-ts.md).

---

## Install

```bash
npm install @flagship.io/js-sdk wingify-fme-node-sdk
# or
yarn add @flagship.io/js-sdk wingify-fme-node-sdk
```

`wingify-fme-node-sdk` is required only if you pass `wingifyOptions` to `Flagship.start()`.

---

## Initialize (dual start)

Call once at process startup (not per request):

```ts
import { Flagship, DecisionMode } from '@flagship.io/js-sdk'

await Flagship.start(
  process.env.FS_ENV_ID!,
  process.env.FS_API_KEY!,
  {
    decisionMode: DecisionMode.DECISION_API,
    fetchNow: false
  },
  {
    accountId: process.env.WINGIFY_ACCOUNT_ID!,
    sdkKey: process.env.WINGIFY_SDK_KEY!,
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

## Create a visitor (per request)

```ts
const visitor = Flagship.newVisitor({
  visitorId: req.headers['x-user-id'] as string ?? 'anonymous',
  hasConsented: true,
  context: {
    plan: 'pro',
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip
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
| `context.ipAddress` | Wingify `ipAddress` |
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
    action: 'purchase',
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

## Full Node (Express) example

```ts
import express from 'express'
import { Flagship, DecisionMode, EventCategory, Event } from '@flagship.io/js-sdk'

async function main () {
  await Flagship.start(
    process.env.FS_ENV_ID!,
    process.env.FS_API_KEY!,
    { decisionMode: DecisionMode.DECISION_API, fetchNow: false },
    {
      accountId: process.env.WINGIFY_ACCOUNT_ID!,
      sdkKey: process.env.WINGIFY_SDK_KEY!
    }
  )

  const app = express()
  app.set('trust proxy', true)

  app.get('/item', async (req, res) => {
    const visitor = Flagship.newVisitor({
      visitorId: String(req.headers['x-user-id'] ?? 'anonymous'),
      hasConsented: true,
      context: {
        plan: 'pro',
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip
      },
      wingifyUserContext: {
        bucketingSeed: 'company-abc',
        postSegmentationVariables: ['plan']
      }
    })

    await visitor.fetchFlags()

    const btnColor = visitor.getFlag('btn_color').getValue('blue')
    const cta = visitor.getFlag('checkoutFlow').getValue('cta', 'Buy now')
    const discount = visitor.getFlag('checkoutFlow').getValue('discount', 0)

    res.json({
      item: { name: 'Flagship T-shirt', price: 20 },
      btnColor,
      cta,
      discount
    })
  })

  app.post('/add-to-cart', async (req, res) => {
    const visitor = Flagship.newVisitor({
      visitorId: String(req.headers['x-user-id'] ?? 'anonymous'),
      hasConsented: true,
      context: {
        userAgent: req.headers['user-agent'],
        ipAddress: req.ip
      }
    })

    await visitor.sendHit(
      new Event({
        category: EventCategory.ACTION_TRACKING,
        action: 'add-to-cart-clicked',
        value: 1
      })
    )

    res.status(204).end()
  })

  app.listen(3000, () => {
    console.log('Listening on http://localhost:3000')
  })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
```

---

## API summary

| Step | API |
| --- | --- |
| Start (once) | `Flagship.start(envId, apiKey, config, wingifyOptions)` |
| Visitor (per request) | `Flagship.newVisitor({ visitorId, hasConsented, context, wingifyUserContext? })` |
| Fetch | `await visitor.fetchFlags()` |
| AB Tasty value | `visitor.getFlag(key).getValue(defaultValue, visitorExposed?)` |
| Wingify variable | `visitor.getFlag(featureKey).getValue(variableKey, defaultValue, visitorExposed?)` |
| Expose later | `await visitor.getFlag(key).visitorExposed()` |
| Track | `await visitor.sendHit(...)` |
