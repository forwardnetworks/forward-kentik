# Architecture

Forward Integration for Kentik is an operator-run Node.js workflow. It reads
Kentik flow evidence, creates a reviewable offline package, and reconciles that
package against a selected Forward network. There is no always-on service in
the MVP and no browser-held credential.

## Trust Boundary

```text
Kentik
  Query API or reviewed JSON export
       |
       | observed flow evidence
       v
Forward Integration for Kentik
  normalize -> map locations -> build package -> review/dry-run
       |
       | explicit operator-approved HTTPS API requests
       v
Forward
  processed snapshots, modeled locations, paths, and intent checks
```

Kentik remains authoritative for observed flow evidence. Forward remains
authoritative for the modeled network, processed snapshots, locations, and
intent-check state. The integration proposes candidate intent; it does not
claim that observed traffic is correct business intent.

## Components

1. `src/adapters/secondary/kentik-http.ts` and `src/adapters/secondary/kentik-portal-http.ts` obtain live or
   sanitized demo evidence.
2. `src/domain/flow.ts` converts provider fields into a provider-neutral flow
   schema.
3. `src/domain/location-map.ts` applies reviewed Forward location mappings.
4. `src/domain/intent-package.ts` creates deterministic candidate checks, a manifest,
   and review reports.
5. `scripts/forward-import-package.ts` validates integrity, resolves the latest
   processed snapshot, dry-runs reconciliation, and applies only explicitly
   allowed mutations.
   Its rules are in `src/domain/package-policy.ts` and
   `src/domain/reconciliation.ts`, the run in `src/usecases/import-package.ts`,
   and the Forward HTTP client in `src/adapters/secondary/forward-http.ts`.
6. `src/domain/dashboard-view.ts` renders bounded evidence and reconciliation summaries;
   it is not a source of truth or a credential store.

## Layout

The source is TypeScript that Node runs directly, with no build step, in a
hexagonal layout:

- `src/domain/`: pure rules. No file, network, process, environment, timer or
  clock access; time, run IDs and file contents are arguments. The only
  imports from outside the domain are `node:crypto` and `node:zlib`.
- `src/ports/`: the interfaces between layers, importing only domain types.
- `src/usecases/`: the application, composed from the domain and the ports.
- `src/adapters/primary/`: the command lines and the local HTTP servers.
- `src/adapters/secondary/`: Kentik, Forward, files, package URLs,
  signatures, processes, schemas, the clock and the environment.
- `scripts/*.ts`: the entry points, which only wire adapters to use cases.

`test/architecture.test.ts` and `test/domain-purity.test.ts` enforce these rules.

## Write Safety

- Dry-run is the default.
- The primary path creates missing managed checks only.
- Changed or stale lifecycle actions require the separate signed approval flow.
- Package checksums, network and snapshot context, location readiness, mutation
  budgets, and post-write readback constrain apply behavior.
- Deletion is not part of the workflow.

See [docs/workflow.md](docs/workflow.md),
[docs/forward-ingest-contract.md](docs/forward-ingest-contract.md), and
[docs/approval-workflow.md](docs/approval-workflow.md) for detailed contracts.
