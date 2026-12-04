import { requestWidgetUpdate } from 'react-native-android-widget'

import { getWidgetSnapshot } from '../alerts-store'
import { SkrWidget } from './SkrWidget'

export async function updateWidgets() {
  await requestWidgetUpdate({
    widgetName: 'SkrPulse',
    renderWidget: () => <SkrWidget snap={getWidgetSnapshot()} />,
    widgetNotFound: () => undefined,
  })
}
