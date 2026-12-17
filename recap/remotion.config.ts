/**
 * Note: When using the Node.JS APIs, the config file
 * doesn't apply. Instead, pass options directly to the APIs.
 *
 * All configuration options: https://remotion.dev/docs/config
 */

import { Config } from "@remotion/cli/config";

Config.setRspack(true);
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);

// npm hoists fonts outside the recap folder. Stop development asset URLs from
// inheriting a ../node_modules path that escapes the Studio bundle.
Config.overrideRspackConfig((current) => ({
  ...current,
  output: { ...current.output, assetModuleFilename: "assets/[contenthash][ext]" },
}));
