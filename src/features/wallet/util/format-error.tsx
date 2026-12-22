export type WalletErrorContext = 'connect' | 'sign-in' | 'sign-message' | 'sign-transaction' | 'transaction' | 'load'

export type WalletErrorDetails = {
  title: string
  message: string
  recovery: string
  variant: 'warning' | 'danger'
  retryable: boolean
}

function getErrorCode(error: unknown): string {
  if (error !== null && typeof error === 'object' && 'code' in error) {
    return String((error as { code?: unknown }).code ?? '')
  }
  return ''
}

function getRawErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '')
  }
  if (typeof error === 'string' && error.trim().length > 0) {
    return error.trim()
  }
  return ''
}

export function isWalletUserCancellation(error: unknown): boolean {
  const code = getErrorCode(error)
  const msg = getRawErrorMessage(error)
  return (
    code === 'ERROR_ASSOCIATION_CANCELLED' ||
    code === '4001' ||
    code === '-3' ||
    /CancellationException|Local association cancelled|user rejected|user cancelled|user canceled|user declined|request rejected|declined by user|cancelled by user|canceled by user|rejected the request|dismissed/i.test(
      msg,
    ) ||
    /cancelled by user|canceled by user/i.test(code)
  )
}

export function describeWalletError(error: unknown, context: WalletErrorContext = 'load'): WalletErrorDetails {
  const code = getErrorCode(error)
  const raw = getRawErrorMessage(error)

  // 1. User cancelled or rejected in wallet
  if (isWalletUserCancellation(error)) {
    if (context === 'connect') {
      return {
        title: 'Wallet connection cancelled',
        message: 'You dismissed the wallet connection prompt before authorization finished.',
        recovery: 'Tap Try Again whenever you are ready to connect your wallet.',
        variant: 'warning',
        retryable: true,
      }
    }
    if (context === 'sign-in') {
      return {
        title: 'Sign-in cancelled',
        message: 'You cancelled or rejected the Sign In With Solana request in your wallet.',
        recovery: 'Nothing was signed. Tap Try Again to reopen your wallet and verify.',
        variant: 'warning',
        retryable: true,
      }
    }
    if (context === 'sign-message' || context === 'sign-transaction') {
      return {
        title: 'Signature cancelled',
        message: 'You cancelled or rejected the signature request in your wallet. Nothing was signed or sent.',
        recovery: 'Tap Try Again whenever you are ready.',
        variant: 'warning',
        retryable: true,
      }
    }
    return {
      title: 'Transaction cancelled',
      message: 'You cancelled or rejected the transaction in your wallet. No funds were moved.',
      recovery: 'Tap Try Again whenever you are ready to submit it.',
      variant: 'warning',
      retryable: true,
    }
  }

  // 2. Wallet not found / MWA session failed / locked / timed out
  if (
    code === 'ERROR_WALLET_NOT_FOUND' ||
    code === 'ERROR_AUTHORIZATION_FAILED' ||
    /Found no installed wallet|no compatible wallet|wallet not found|association|session not established|timed out|timeout|seed vault|wallet.*locked|ECONNREFUSED|WebSocket/i.test(
      raw,
    )
  ) {
    return {
      title: 'Wallet unavailable',
      message:
        context === 'transaction'
          ? 'Could not reach your wallet or the session timed out. No transaction was sent.'
          : 'Could not reach your wallet or the session timed out.',
      recovery:
        'Unlock your wallet (or Seed Vault on Seeker), make sure a Solana wallet is installed, and tap Try Again.',
      variant: 'danger',
      retryable: true,
    }
  }

  // 3. Session expired
  if (/session expired|sign in with solana first|401/i.test(raw)) {
    return {
      title: 'Session expired',
      message: 'Your Seeker Tracker sign-in session has expired.',
      recovery: 'Sign in with Solana again to continue.',
      variant: 'warning',
      retryable: true,
    }
  }

  // 4. Insufficient balance / fees
  if (
    /Not enough SOL|insufficient funds|insufficient lamports|attempt to debit an account|no record of a prior credit|0x1\b/i.test(
      raw,
    )
  ) {
    return {
      title: 'Insufficient balance',
      message:
        'Your wallet does not have enough SOL or tokens to cover this transaction and network fees. No funds were moved.',
      recovery: 'Add SOL or tokens to your wallet and tap Try Again.',
      variant: 'danger',
      retryable: true,
    }
  }

  // 5. Simulation / blockhash / slippage / on-chain transaction failure
  if (
    /simulation failed|blockhash not found|blockhash|slippage|custom program error|transaction failed|preflight|sendTransaction|transaction expired|already been processed/i.test(
      raw,
    )
  ) {
    return {
      title: 'Transaction failed',
      message:
        'The transaction could not be completed on Solana (for example, the quote or blockhash expired, or slippage changed). No funds were moved unless a confirmed signature appears in your wallet activity.',
      recovery: 'Refresh and tap Try Again to build a fresh transaction.',
      variant: 'danger',
      retryable: true,
    }
  }

  // 6. Network / RPC / rate-limit / non-JSON / server errors (never expose raw JSON parse crashes)
  if (
    /Unexpected token|is not valid JSON|JSON Parse error|max usage|rate limit|too many requests|429|500|502|503|504|Network request failed|UnknownHostException|Failed to fetch|Bad response from API|RPC|temporarily unavailable|Unable to resolve host/i.test(
      raw,
    )
  ) {
    return {
      title: 'Network temporarily unavailable',
      message:
        context === 'transaction'
          ? 'Could not reach Solana or Seeker Tracker while preparing or confirming the transaction.'
          : 'Could not reach Solana or Seeker Tracker right now.',
      recovery: 'Check your internet connection and tap Try Again in a moment.',
      variant: 'danger',
      retryable: true,
    }
  }

  // 7. Generic fallback
  const fallbackTitle =
    context === 'transaction'
      ? 'Transaction could not be completed'
      : context === 'sign-in'
        ? 'Sign-in could not be completed'
        : context === 'connect'
          ? 'Could not connect wallet'
          : context === 'sign-message' || context === 'sign-transaction'
            ? 'Signature could not be completed'
            : "Couldn't load"

  return {
    title: fallbackTitle,
    message: raw || 'Something went wrong while completing your request.',
    recovery:
      context === 'transaction'
        ? 'Check your wallet activity before retrying, then tap Try Again.'
        : 'Tap Try Again in a moment.',
    variant: 'danger',
    retryable: true,
  }
}

export function formatError(error: unknown, context?: WalletErrorContext) {
  const details = describeWalletError(error, context)
  return `${details.message} ${details.recovery}`
}
