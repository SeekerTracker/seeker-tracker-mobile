import { Redirect } from 'expo-router'

/** The Markets tab was removed in v1.2.2; token and swap routes remain. */
export default function MarketsIndex() {
  return <Redirect href="/(pulse)" />
}
