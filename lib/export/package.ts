import { strToU8, zipSync, type Zippable } from "fflate";
import { Rels, tag, xmlFile } from "./xml";

const DEFAULTS: Record<string, string> = {
  rels: "application/vnd.openxmlformats-package.relationships+xml",
  xml: "application/xml",
  png: "image/png",
  jpeg: "image/jpeg",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export class OfficePackage {
  readonly root = new Rels();
  private readonly files: Zippable = {};
  private readonly types: Record<string, string> = {};

  put(path: string, root: string, type: string, rels?: Rels) {
    this.files[path] = strToU8(xmlFile(root));
    this.types[path] = type;
    if (!rels) return;
    const cut = path.lastIndexOf("/") + 1;
    this.files[`${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`] = strToU8(rels.xml());
  }

  putBytes(path: string, bytes: Uint8Array) {
    this.files[path] = [bytes, { level: 0 }];
  }

  zip(): Uint8Array<ArrayBuffer> {
    const types = tag(
      "Types",
      { xmlns: "http://schemas.openxmlformats.org/package/2006/content-types" },
      ...Object.entries(DEFAULTS).map(([ext, type]) => tag("Default", { Extension: ext, ContentType: type })),
      ...Object.entries(this.types).map(([path, type]) => tag("Override", { PartName: `/${path}`, ContentType: type })),
    );
    return zipSync({ "[Content_Types].xml": strToU8(xmlFile(types)), "_rels/.rels": strToU8(this.root.xml()), ...this.files });
  }
}
