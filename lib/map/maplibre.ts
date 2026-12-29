import { addProtocol } from "maplibre-gl";
import { pmtilesProtocol } from "./pmtilesProtocol";

addProtocol("pmtiles", pmtilesProtocol.tile);

export { Map, NavigationControl, Popup } from "maplibre-gl";
