// @ts-nocheck -- throwaway e2e proof
import { it } from "vite-plus/test"; import * as D from "./e2eDesk.ts"; import * as K from "./e2eKit.ts"; import * as W from "./e2eWs.ts"; import * as T from "./e2ePast.ts";
it("requests an agent lost in a restart", async () => { D.os(); W.dropGitEnv(); await T.lost(K.LABEL); }, 1_200_000);
