declare module "seek-bzip" {
  const Bunzip: { decode(input: Uint8Array | ArrayBufferLike, expectedSize?: number): Uint8Array };
  export default Bunzip;
}
