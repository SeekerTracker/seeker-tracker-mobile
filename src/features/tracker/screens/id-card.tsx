import * as Sharing from 'expo-sharing'
import { LinearGradient } from 'expo-linear-gradient'
import React, { useRef, useState } from 'react'
import { Image, View } from 'react-native'
import { captureRef } from 'react-native-view-shot'

import { fmtNum, short } from '../format'
import { C } from '../theme'
import { Btn, ErrorNote, Row, T } from '../ui'

export interface IdCardData {
  name: string | null
  owner: string
  genesis: boolean | null
  skrHeld: number | null
  skrStaked: number | null
  rank?: number | null
}

/** Shareable Seeker ID card: rendered as a view, captured to PNG and handed to the Android share sheet. */
export function SeekerIdCard({ data }: { data: IdCardData }) {
  const ref = useRef<View>(null) as unknown as React.RefObject<never>
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  async function share() {
    setBusy(true)
    setError(null)
    try {
      const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' })
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device')
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share your Seeker ID' })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ gap: 10 }}>
      <View ref={ref} collapsable={false} style={{ borderRadius: 22, overflow: 'hidden' }}>
        <LinearGradient colors={['#0B3A33', '#031A17']} style={{ padding: 20, gap: 14 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={8}>
              <Image
                source={require('../../../../assets/images/icon.png')}
                style={{ width: 28, height: 28, borderRadius: 7 }}
              />
              <T bold color={C.mint} size={12}>
                SEEKER TRACKER
              </T>
            </Row>
            {data.genesis ? (
              <T bold color={C.mint} size={12}>
                ✓ Seeker Genesis
              </T>
            ) : null}
          </Row>
          <T bold size={30}>
            {data.name ?? short(data.owner, 6)}
          </T>
          <T muted size={12}>
            {short(data.owner, 8)}
          </T>
          <Row gap={18}>
            <View>
              <T muted size={11}>
                SKR held
              </T>
              <T bold size={18}>
                {fmtNum(data.skrHeld, (data.skrHeld ?? 0) < 1000 ? 2 : 0)}
              </T>
            </View>
            <View>
              <T muted size={11}>
                SKR staked
              </T>
              <T bold size={18}>
                {fmtNum(data.skrStaked, 0)}
              </T>
            </View>
            {data.rank ? (
              <View>
                <T muted size={11}>
                  ID rank
                </T>
                <T bold size={18}>
                  #{fmtNum(data.rank, 0)}
                </T>
              </View>
            ) : null}
          </Row>
          <T muted size={10}>
            seekertracker.com
          </T>
        </LinearGradient>
      </View>
      {error ? <ErrorNote error={error} /> : null}
      <Btn title="Share Seeker ID card" icon="share-social-outline" loading={busy} onPress={() => void share()} />
    </View>
  )
}
