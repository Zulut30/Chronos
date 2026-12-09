cd apps/server
vp test run src/orchestration-v2/Adapters/AntigravityAdapterV2.test.ts src/provider/Drivers/AntigravityDriver.test.ts src/provider/antigravityAuthSupport.test.ts src/provider/antigravityUsageLimits.test.ts
vp test run src/storageCleanup.test.ts -t "No project"
