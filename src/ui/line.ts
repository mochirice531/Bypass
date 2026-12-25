import { createContext, useContext } from 'react';
import type { LineDef } from '../data/line.ts';

/** 目前正在排的路線。路線裡的元件都從這裡讀，不直接讀某一條線的資料 */
export const LineContext = createContext<LineDef>(null!);
export const useLine = () => useContext(LineContext);
