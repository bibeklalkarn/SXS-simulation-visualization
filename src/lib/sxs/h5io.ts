/** Thin, isomorphic (browser + Node) wrapper over h5wasm for reading in-memory HDF5 files. */
import h5wasm from "h5wasm";

export interface H5Dataset { shape: number[]; value: ArrayLike<number> | Uint8Array }
export interface H5Handle {
  attr(name: string): unknown;
  has(path: string): boolean;
  dataset(path: string): H5Dataset;
  close(): void;
}

let counter = 0;

export async function openH5(bytes: Uint8Array): Promise<H5Handle> {
  const { FS } = await h5wasm.ready;
  const path = `/sxs_${counter++}.h5`;
  FS.writeFile(path, bytes);
  const f = new h5wasm.File(path, "r");
  return {
    attr: (n) => (f.attrs as Record<string, { value: unknown }>)[n]?.value,
    has: (p) => f.get(p) != null,
    dataset: (p) => {
      const d = f.get(p) as unknown as { shape: number[]; value: ArrayLike<number> };
      if (!d) throw new Error(`HDF5 dataset not found: ${p}`);
      return { shape: d.shape, value: d.value };
    },
    close: () => { f.close(); try { FS.unlink(path); } catch { /* ignore */ } },
  };
}
