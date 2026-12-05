import { getAddMemoInstruction } from '@solana-program/memo'
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token'
import { AccountRole, address as toAddress, createNoopSigner, type Instruction } from '@solana/kit'

import { buildTransaction } from './messages'
import type { ProConfig } from './types'

export const PRO_PRICE_LABEL = 'Unlock Pro, 1,000 SKR'

/**
 * Builds the Pro payment: create the destination's SKR token account if it is missing (idempotent, paid by the
 * payer), transferChecked of exactly the Pro price in SKR from the payer to the PINNED destination, and the memo
 * `seekertracker-pro:<payer>`. The Worker's fixed reference key is appended (read-only) to the transfer so a
 * restore can find the payment later. Nothing is sent here: the wallet must sign and approve it.
 */
export async function buildProPaymentTransaction(payer: string, cfg: ProConfig) {
  if (!cfg.destination) throw new Error('Pro is not configured')
  if (payer === cfg.destination) throw new Error('You cannot pay Pro to your own wallet.')
  const payerSigner = createNoopSigner(toAddress(payer))
  const mint = toAddress(cfg.mint)
  const destination = toAddress(cfg.destination)
  const [source] = await findAssociatedTokenPda({ owner: toAddress(payer), mint, tokenProgram: TOKEN_PROGRAM_ADDRESS })
  const [destinationAta] = await findAssociatedTokenPda({
    owner: destination,
    mint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  })
  const createAta = getCreateAssociatedTokenIdempotentInstruction({
    payer: payerSigner,
    ata: destinationAta,
    owner: destination,
    mint,
  })
  const transfer = getTransferCheckedInstruction({
    source,
    mint,
    destination: destinationAta,
    authority: payerSigner,
    amount: BigInt(cfg.priceBaseUnits),
    decimals: cfg.decimals,
  })
  const withReference: Instruction = cfg.reference
    ? {
        ...transfer,
        accounts: [...(transfer.accounts ?? []), { address: toAddress(cfg.reference), role: AccountRole.READONLY }],
      }
    : transfer
  return buildTransaction(payer, [
    createAta,
    withReference,
    getAddMemoInstruction({ memo: `${cfg.memoPrefix}${payer}` }),
  ])
}
