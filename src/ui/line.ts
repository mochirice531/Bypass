import { createContext, useContext } from 'react';
import type { LineDef } from '../data/line.ts';
import { systemFor } from '../data/systems.ts';

/** 目前正在排的路線。路線裡的元件都從這裡讀，不直接讀某一條線的資料 */
export const LineContext = createContext<LineDef>(null!);
export const useLine = () => useContext(LineContext);
/** 目前路線所屬系統的主題 */
export const useTheme = () => systemFor(useLine().id).theme;
