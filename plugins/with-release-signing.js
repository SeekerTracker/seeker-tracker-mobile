// Expo config plugin: sign release builds with a real upload key instead of the debug key.
// The keystore and its passwords never live in this repo. Gradle reads them from properties that
// are set outside git, e.g. in ~/.gradle/gradle.properties:
//
//   SEEKER_TRACKER_UPLOAD_STORE_FILE=/Users/you/.seeker-tracker/release.keystore
//   SEEKER_TRACKER_UPLOAD_STORE_PASSWORD=...
//   SEEKER_TRACKER_UPLOAD_KEY_ALIAS=seeker-tracker
//   SEEKER_TRACKER_UPLOAD_KEY_PASSWORD=...
//
// or as ORG_GRADLE_PROJECT_<NAME> environment variables. Without them, release builds keep the
// Expo default (debug key) so local and CI builds still work.
const { withAppBuildGradle } = require('expo/config-plugins')

const MARKER = '// seeker-tracker: release signing'

const SIGNING_BLOCK = `
        ${MARKER}
        release {
            if (findProperty('SEEKER_TRACKER_UPLOAD_STORE_FILE')) {
                storeFile file(findProperty('SEEKER_TRACKER_UPLOAD_STORE_FILE'))
                storePassword findProperty('SEEKER_TRACKER_UPLOAD_STORE_PASSWORD')
                keyAlias findProperty('SEEKER_TRACKER_UPLOAD_KEY_ALIAS')
                keyPassword findProperty('SEEKER_TRACKER_UPLOAD_KEY_PASSWORD')
            }
        }`

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents
    if (src.includes(MARKER)) return cfg
    src = src.replace(/signingConfigs\s*\{/, (m) => `${m}${SIGNING_BLOCK}`)
    src = src.replace(
      /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/,
      `$1signingConfig findProperty('SEEKER_TRACKER_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`,
    )
    cfg.modResults.contents = src
    return cfg
  })
}
