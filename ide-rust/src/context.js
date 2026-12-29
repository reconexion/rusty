import { createContext, useContext } from 'react';

export const IdeContext = createContext(null);
export const useIde = () => useContext(IdeContext);
