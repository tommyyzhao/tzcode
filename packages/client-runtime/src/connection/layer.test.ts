import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { assert, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import * as Persistence from "../platform/persistence.ts";
import { adoptLinkedEnvironments } from "./layer.ts";
import * as ConnectionOnboarding from "./onboarding.ts";
import * as EnvironmentRegistry from "./registry.ts";

const [hub, removed, fresh] = ["hub", "removed", "fresh"].map((id) => EnvironmentId.make(id));

it.effect("pairs linked environments that are neither saved nor removed", () =>
  Effect.gen(function* () {
    const paired = yield* Deferred.make<string>();
    const asked: Array<"list" | "pair"> = [];
    const entries = yield* SubscriptionRef.make(new Map([[hub, {}]]));
    // The link list is read first; every later request asks for a pairing.
    const run = () =>
      Effect.sync(() => {
        if (asked.length === 0) {
          asked.push("list");
          return { links: [hub, removed, fresh].map((environmentId) => ({ environmentId })) };
        }
        asked.push("pair");
        return { type: "credential", urls: ["http://dead", "http://live"], credential: "code" };
      });

    const fiber = yield* adoptLinkedEnvironments().pipe(
      Effect.provideService(EnvironmentRegistry.EnvironmentRegistry, {
        entries,
        run,
        followStream: () => Stream.make(Option.some({})),
      } as never),
      Effect.provideService(ConnectionOnboarding.ConnectionOnboarding, {
        reaches: ({ host }: { host: string }) => Effect.succeed(host === "http://live"),
        registerPairing: ({ host }: { host: string }) => Deferred.succeed(paired, host),
      } as never),
      Effect.provideService(Persistence.ConnectionTargetStore, {
        listRemoved: Effect.succeed([removed]),
      } as never),
      Effect.scoped,
      Effect.forkChild,
    );

    assert.equal(yield* Deferred.await(paired), "http://live");
    assert.deepEqual(asked, ["list", "pair"]);
    yield* Fiber.interrupt(fiber);
  }),
);
