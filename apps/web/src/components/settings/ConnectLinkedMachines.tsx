import { useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  type ConnectableLinkedMachine,
  connectableLinkedMachines,
} from "@t3tools/client-runtime/linked-thread";
import { AuthAccessWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";
import { useState } from "react";

import { environmentIdsKey } from "~/state/environmentAtomList";
import { useEnvironments } from "~/state/environments";
import { addEnvironmentPrefillAtom, useLinkedPairing } from "~/state/linkedThreadView";
import { peerLinkListsAtom, usePeerLinkHosts } from "~/state/peerLinks";
import { useEnvironmentsWithScope } from "~/state/session";
import { Button } from "../ui/button";
import { stackedThreadToast, toastManager } from "../ui/toast";

function useConnectableLinkedMachines() {
  const { environments } = useEnvironments();
  const hosts = usePeerLinkHosts();
  const writable = useEnvironmentsWithScope(hosts, AuthAccessWriteScope);
  const lists = useAtomValue(
    peerLinkListsAtom(environmentIdsKey(hosts.map((host) => host.environmentId))),
  );
  return connectableLinkedMachines(
    hosts.flatMap((host, index) => {
      const list = lists[index];
      return writable.has(host.environmentId) && list?._tag === "Success"
        ? [{ environmentId: host.environmentId, links: list.value.links }]
        : [];
    }),
    new Set(environments.map((environment) => environment.environmentId)),
  );
}

/** Tries each link to the machine until one of them gets this client connected. */
function useConnectLinkedMachine() {
  const pairThroughLink = useLinkedPairing();
  return async ({ viaEnvironmentIds, environmentId, label }: ConnectableLinkedMachine) => {
    const attempt = (viaEnvironmentId: EnvironmentId | null) =>
      pairThroughLink({ viaEnvironmentId, environmentId, label });
    const [first = null, ...rest] = viaEnvironmentIds;
    let outcome = await attempt(first);
    for (const via of rest) {
      if (outcome.type === "connected") break;
      outcome = await attempt(via);
    }
    return outcome;
  };
}

export function ConnectLinkedMachineButton(props: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const machine = useConnectableLinkedMachines().find(
    (candidate) => candidate.environmentId === props.environmentId,
  );
  const connect = useConnectLinkedMachine();
  const setPrefill = useAtomSet(addEnvironmentPrefillAtom);
  const [busy, setBusy] = useState(false);
  if (machine === undefined) return null;
  const run = async () => {
    setBusy(true);
    const outcome = await connect(machine);
    setBusy(false);
    if (outcome.type === "manual") {
      setPrefill({
        environmentId: machine.environmentId,
        label: outcome.label,
        host: outcome.host ?? machine.address,
      });
    } else if (outcome.type === "unreachable") {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not connect to ${{ environment: outcome.label }}`,
          description: gt`None of its addresses answer from this device.`,
        }),
      );
    }
  };
  return (
    <Button size="xs" disabled={busy} onClick={() => void run()}>
      {busy ? gt`Connecting…` : gt`Connect`}
    </Button>
  );
}

export function ConnectAllLinkedMachinesButton() {
  const gt = useGT();
  const machines = useConnectableLinkedMachines();
  const connect = useConnectLinkedMachine();
  const [busy, setBusy] = useState(false);
  if (!busy && machines.length === 0) return null;
  const run = async () => {
    setBusy(true);
    const failed: string[] = [];
    // One at a time: each pairing writes to the same saved-connection list.
    for (const machine of machines) {
      const outcome = await connect(machine);
      if (outcome.type !== "connected") failed.push(machine.label);
    }
    setBusy(false);
    if (failed.length > 0) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not connect every linked machine`,
          description: failed.join(", "),
        }),
      );
    }
  };
  return (
    <Button size="xs" variant="ghost-muted" disabled={busy} onClick={() => void run()}>
      {busy ? gt`Connecting…` : gt`Connect all`}
    </Button>
  );
}
