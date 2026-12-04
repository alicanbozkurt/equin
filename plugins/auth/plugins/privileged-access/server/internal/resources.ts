import { serveCollection } from "@plugins/network/plugins/live/server";
import { mainWriteWatch } from "../../core";
import { _mainWriteWatch } from "./tables";

export const mainWriteWatchServed = serveCollection(mainWriteWatch, {
  from: _mainWriteWatch,
});
