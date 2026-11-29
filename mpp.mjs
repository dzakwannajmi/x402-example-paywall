// The same quote, sold with MPP (the Machine Payments Protocol) beside the x402 route. Testnet only. Not a real service.
//
// GET /mpp/quote is an MPP charge route: an unpaid request gets a 402 with an MPP challenge (the WWW-Authenticate:
// Payment header), and a request that carries a valid credential for it gets the quote. The payer signs a transfer of
// 0.001 USDC to the same receiving address as the x402 route; the official @stellar/mpp server checks it and sends it
// to the Stellar test network. Wasit checks this route with MPP-01.
//
// GET /mpp/channel sells the same quote through a one-way payment channel: the buyer has put USDC into a channel
// contract once, and pays each request with a signed commitment (a voucher for the cumulative amount owed so far)
// instead of a transaction. The official @stellar/mpp server checks each commitment against the channel contract on the
// Stellar test network. Wasit checks this route with MPP-10, MPP-11, MPP-12 and MPP-14; it never runs MPP-13, which
// closes a channel for good.
//
// The server holds no Stellar key. On the charge route the payer's own account sends the transfer and pays its fee. On
// the channel route no transaction is sent at all, and with no fee payer configured the server cannot close the
// channel (it refuses a close credential). The secrets that bind each challenge to this process are made at start and
// never written anywhere, so a restart makes the old challenges invalid, which is what a seller for practice wants.
import crypto from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk";
import { Mppx, Store, charge } from "@stellar/mpp/charge/server";
import { stellar as channelMethod } from "@stellar/mpp/channel/server";
import { USDC_TESTNET_ADDRESS } from "@x402/stellar";

const NETWORK = "stellar:testnet";
export const MPP_CHARGE_PATH = "/mpp/quote";
const MPP_CHARGE_AMOUNT = "0.001";

export const MPP_CHANNEL_PATH = "/mpp/channel";
const MPP_CHANNEL_AMOUNT = "0.001";
// This example's own channel on the test network, opened 2026-11-29 with the one-way-channel contract
// (stellar-experimental/one-way-channel): token USDC, funded with 1 USDC by the testnet account that pays the checks,
// paying out to the same receiving address as the other routes, refund waiting period 17280 ledgers. Public values.
export const MPP_CHANNEL_CONTRACT = "CBJJLXRNSFBXXYIYMDM2F5WYTTZOAJODD6Y734MEB5ASN33Q6T77XCUE";
// The ed25519 public key the channel was opened with. Its secret signs the commitments; it is kept in the repository
// secret COMMITMENT_SECRET_HEX and is given to the Wasit step only, never to this server.
const MPP_CHANNEL_COMMITMENT_KEY = StrKey.encodeEd25519PublicKey(
  Buffer.from("469652cc1b5d9d776df7f76cb632f59c810e00e4c290189f7c1809277d241f4d", "hex"),
);

export function addMppRoutes(app, { payTo, resource }) {
  const mppx = Mppx.create({
    secretKey: crypto.randomBytes(32).toString("hex"),
    methods: [
      charge({
        recipient: payTo,
        // The test network's USDC as its token contract (C...), the asset the x402 route is priced in too.
        currency: USDC_TESTNET_ADDRESS,
        network: NETWORK,
        // One process, kept in memory: enough for practice. A real service needs a shared store (see @stellar/mpp).
        store: Store.memory(),
      }),
    ],
  });

  const channelMppx = Mppx.create({
    secretKey: crypto.randomBytes(32).toString("hex"),
    methods: [
      channelMethod({
        channel: MPP_CHANNEL_CONTRACT,
        commitmentKey: MPP_CHANNEL_COMMITMENT_KEY,
        // Checked against the channel on the chain: a channel that pays out elsewhere, or in another token, is refused.
        recipient: payTo,
        currency: USDC_TESTNET_ADDRESS,
        network: NETWORK,
        // Tracks the cumulative amount and the replays, in memory: enough for one process (see @stellar/mpp).
        store: Store.memory(),
      }),
    ],
  });

  app.get(MPP_CHARGE_PATH, async (req, res, next) => {
    try {
      const result = await Mppx.toNodeListener(
        mppx.charge({ amount: MPP_CHARGE_AMOUNT, currency: USDC_TESTNET_ADDRESS, recipient: payTo }),
      )(req, res);
      // A 402 has been written and ended already, with its challenge.
      if (result.status === 402) return;
      // Paid: the Payment-Receipt header is set; the body is the resource.
      return res.json(resource);
    } catch (error) {
      return next(error);
    }
  });

  app.get(MPP_CHANNEL_PATH, async (req, res, next) => {
    try {
      const result = await Mppx.toNodeListener(channelMppx.channel({ amount: MPP_CHANNEL_AMOUNT }))(req, res);
      // A 402 has been written and ended already: a challenge, or a commitment that was refused.
      if (result.status === 402) return;
      // Paid with a commitment the server accepted; the body is the resource.
      return res.json(resource);
    } catch (error) {
      return next(error);
    }
  });

  return [
    `GET ${MPP_CHARGE_PATH} (MPP charge, ${MPP_CHARGE_AMOUNT} USDC, ${NETWORK})`,
    `GET ${MPP_CHANNEL_PATH} (MPP channel ${MPP_CHANNEL_CONTRACT.slice(0, 8)}..., ${MPP_CHANNEL_AMOUNT} USDC, ${NETWORK})`,
  ];
}
