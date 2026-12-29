import { randomBytes } from 'crypto';
import { v4 as uuid } from 'uuid';

import { InternalID } from '@sqltools/types';
export default (() => uuid({ random: randomBytes(16) })) as () => InternalID;
