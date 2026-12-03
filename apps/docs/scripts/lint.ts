import { check } from './check-links';

const dead = check();
if (dead > 0) {
  process.exit(1);
}
