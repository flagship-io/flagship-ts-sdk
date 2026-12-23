# Wingify integration with Flagship JS SDK

Use AB Tasty (Flagship) and Wingify Feature Management from a **single SDK API**.

Choose the guide for your runtime:

| Runtime | Document |
| --- | --- |
| **Browser (TypeScript)** | [wingify-integration-browser-ts.md](./wingify-integration-browser-ts.md) |
| **Node.js (TypeScript)** | [wingify-integration-node-ts.md](./wingify-integration-node-ts.md) |

Both use the same package (`@flagship.io/js-sdk` + optional peer `wingify-fme-node-sdk`) and the same dual-start / `getValue` patterns. The Node guide uses server-side examples (`process.env`, Express, `req.ip`); the browser guide uses `navigator.userAgent` and DOM usage.
