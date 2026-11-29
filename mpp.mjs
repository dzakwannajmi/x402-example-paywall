// The same quote, sold with MPP (the Machine Payments Protocol) beside the x402 route. Testnet only. Not a real service.
//
// GET /mpp/quote is an MPP charge route: an unpaid request gets a 402 with an MPP challenge (the WWW-Authenticate:
// Payment header), and a request that carries a valid credential for it gets the quote. The payer signs a transfer of
// 0.001 USDC to the same receiving address as the x402 route; the official @stellar/mpp server checks it and sends it
// to the Stellar test network. Wasit checks this route with MPP-01.
//
// The server holds no Stellar key: the payer's own account sends the transfer and pays its fee. The secret that binds
// each challenge to this process is made at start and never written anywhere, so a restart makes the old challenges
// invalid, which is what a seller for practice wants.
import crypto from "node:crypto";
import { Mppx, Store, charge } from "@stellar/mpp/charge/server";
import { USDC_TESTNET_ADDRESS } from "@x402/stellar";

const NETWORK = "stellar:testnet";
export const MPP_CHARGE_PATH = "/mpp/quote";
const MPP_CHARGE_AMOUNT = "0.001";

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

  return [`GET ${MPP_CHARGE_PATH} (MPP charge, ${MPP_CHARGE_AMOUNT} USDC, ${NETWORK})`];
}
