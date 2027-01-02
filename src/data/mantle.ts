// sRGB swatches. Each exhibit supplies its own palette and embroidery.
export interface MantleTheme {
  motif:'vortex'|'lily';
  shade:number;
  silk:number;
  bloom:number;
  halo:number;
  thread:number;
  ribbon:number;
}

export const starryMantle:MantleTheme={
  motif:'vortex',shade:0x061e43,silk:0x195895,bloom:0xffbf25,
  halo:0x579fe0,thread:0xffcf47,ribbon:0xf06728,
};

export const gardenMantle:MantleTheme={
  motif:'lily',shade:0x116267,silk:0x62d5ae,bloom:0xf279ad,
  halo:0xb498ec,thread:0xffdf8b,ribbon:0xe8739c,
};
