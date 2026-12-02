// JS-Seite des Disc-Image-Lesers: Play! ruft read/getFileSize/isDone aus dem WASM-Thread auf.
export default class DiscImageDevice {
  constructor(module){ this.module = module; this.doneFlag = false; this.file = null; }
  read(dstPtr, offset, size){
    if(!this.file) throw new Error("No file set.");
    this.doneFlag = false;
    this.file.slice(offset, offset + size).arrayBuffer().then(buf => {
      this.module.HEAPU8.set(new Uint8Array(buf), dstPtr);
      this.doneFlag = true;
    });
  }
  getFileSize(){ if(!this.file) throw new Error("No file set."); return this.file.size; }
  isDone(){ return this.doneFlag; }
  setFile(file){ this.file = file; }
}
