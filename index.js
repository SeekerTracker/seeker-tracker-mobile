// index.js
import './polyfill'
import 'expo-router/entry'
import { registerWidgetTaskHandler } from 'react-native-android-widget'

import { widgetTaskHandler } from './src/features/tracker/widget/task-handler'
import './src/features/tracker/alerts-task'

registerWidgetTaskHandler(widgetTaskHandler)
