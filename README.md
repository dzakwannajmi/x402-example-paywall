# x402 example paywall

A small x402 seller on the Stellar test network, which sells the same quote with MPP too, and the GitHub workflow
that checks it with Wasit on every pull request. It is practice material: testnet only, no real money, not a real
service.

## What is in it

| Path | What it is |
| --- | --- |
| `server.mjs` | The seller. One x402 route, `GET /paid`, answers `402 Payment Required` with a payment request. It refuses a request for a language it does not have (a header `x-quote-lang` other than `en`) with `400`. |
| `mpp.mjs` | The same quote sold with MPP (the Machine Payments Protocol): `GET /mpp/quote` is an MPP charge route on the official `@stellar/mpp` server. An unpaid request gets `402` with an MPP challenge (`WWW-Authenticate: Payment`); the payer's own account sends a transfer of 0.001 USDC to the same receiving address, and pays its fee. `GET /mpp/channel` sells it through a one-way payment channel: the buyer put 1 USDC into this example's channel contract once (`CBJJLXRN...XCUE` on the test network), and pays each request of 0.001 USDC with a signed commitment, with no transaction. The seller holds no Stellar key, so it cannot close the channel. |
| `scripts/serve.mjs` | Starts the seller with a small local stand-in for the facilitator, so it runs with no internet access (for `npm run serve`). |
| `wasit.config.json` | Tells Wasit how to start the seller, where it listens, and which endpoints to check (the x402 route and the two MPP routes; for the channel route, the channel and the terms it was opened with). |
| `.github/workflows/wasit.yml` | The workflow: install, start the seller, run the checks, comment on the pull request. |
| `project.json` | The seller's settings. The payee is the public address of a testnet account of ours that holds a testnet USDC trustline, so it can be paid. |

## What the workflow does

On every pull request, every push to `main` and every manual run (workflow_dispatch), one job named **Wasit**:

1. installs the seller with `npm ci`;
2. starts it inside the job with `npm start` (it uses the public testnet facilitator), and waits until it answers;
3. runs the read-only checks X402-01 to X402-05 against `GET /paid`. These check that an unpaid request is answered
   with `402`, that the payment header is there and decodes, that the required fields are present and that the
   network is a valid identifier. No payment is made and nothing is signed;
4. on a push to `main` and on a manual run only, runs the payment checks X402-06 to X402-11 on the Stellar test
   network, paying from a testnet account kept in the repository secret `WASIT_TESTNET_PAYER`. Each payment is
   at most $1.00 and a run at most $5.00; at this route's price of $0.005 a run signs at most $0.0225.
   X402-11 sends a valid payment with a request the seller must refuse, the `reject` case in `wasit.config.json`
   (a language it does not have), then reads the chain until that payment's authorization has expired, about
   five minutes at the default lifetime, to show it was never taken. On the same runs it runs MPP-01 against
   `GET /mpp/quote`: one payment of 0.001 USDC from the same testnet account, planned before anything is signed and
   read back from the chain afterwards, under the same caps (a run with both routes signs at most $0.0235). It also
   runs the channel checks MPP-10, MPP-11, MPP-12 and MPP-14 against `GET /mpp/channel`, signing commitments with
   the channel's commitment key from the repository secret `COMMITMENT_SECRET_HEX`. MPP-10 reads the channel from
   the chain and compares it with the terms in `wasit.config.json`; the others check that the seller accepts a
   commitment that pays one more request and refuses one that does not, a replayed one, and an old one presented
   again. Commitments are off-chain, so they send no transaction and are not counted in the caps. MPP-13, which
   closes the channel for good, is never run;
5. writes a summary and, on a pull request, one comment with the result and what changed since the last green run
   on `main`;
6. stops the seller and fails the job if any check failed.

On a pull request the payment checks are not run, and the key is not given to the job. MPP has no check that needs
no payment or key, so on a pull request the MPP routes have no verdict ("not run: read-only tier"); that is not counted as a
change since `main`.

## Run the same checks on your computer

You need Node.js 22 or newer.

```
npm ci
npm run check -- --offline
```

`npm run check -- --offline` starts the seller with the local stand-in for the facilitator, runs Wasit's read-only checks
and writes `report.md` and `report.json`, the same way the workflow does.

## The `broken-paywall` branch

`main` conforms: all five checks pass. The `broken-paywall` branch adds one block to `server.mjs`, "show friendlier
network names in the challenge", which rewrites `stellar:testnet` as `stellar-testnet`. A client expects the standard
CAIP-2 form (`namespace:reference`), so X402-05 fails and the pull request check turns red. The comment shows the
expected and the actual value and what to change. Fix the block (or delete it) and the check turns green again.

## Safety

- The seller listens on `127.0.0.1` only and uses the Stellar test network.
- There is no key, secret or token in the files of this repository. The payment checks read a testnet key from
  the repository secret `WASIT_TESTNET_PAYER`, given to the Wasit step only (as `STELLAR_PRIVATE_KEY` for x402 and
  `MPP_PAYER_SECRET` for MPP) and only on a push to `main` or a manual run. It is a dedicated testnet account that
  holds no real funds. The channel's commitment key is in the repository secret `COMMITMENT_SECRET_HEX`, given to
  the Wasit step only, on the same runs; it signs commitments for this channel only and holds no funds. The MPP
  routes bind their challenges with secrets made at each start and never written down.
- The workflow has `contents: read`, `pull-requests: write` and `actions: read`, and it does not use
  `pull_request_target`.
- The actions are pinned to full commit SHAs.

Evidence pull request (do not merge): it changes this line only, to show the comment of Wasit's read-only tier with the line that counts the recent failures on `main`.

## License

MIT. See `LICENSE`.
