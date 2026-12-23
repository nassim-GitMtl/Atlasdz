import raw from '../../public/fennou/config.json';

import { parseFennouConfig } from './fennou';

/** The site reads the same file the app downloads from /fennou/config.json. */
export const FENNOU_CONFIG = parseFennouConfig(raw);
