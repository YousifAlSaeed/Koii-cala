import { platform } from '../core/platform';
import { getState, subscribe } from '../core/store';
import { clockHour, daylight, SUNRISE, SUNSET } from '../pond/daylight';

/** Morning until noon, afternoon until the pond's sun sets, evening until it rises again. */
export function greetingFor(hour: number): string {
  if (hour >= SUNRISE && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < SUNSET) return 'Good afternoon';
  return 'Good evening';
}

/** The name from Settings, or the one the computer knows the user by. Usernames are often all lower case. */
export function nameToGreet(chosen: string, username: string): string {
  const own = chosen.trim();
  if (own) return own;
  const [first = '', ...rest] = username.trim();
  return first.toLocaleUpperCase() + rest.join('');
}

/** "Good morning, Mina" in the top left corner of the pond. */
export function mountGreeting(host: HTMLElement): () => void {
  const root = document.createElement('p');
  root.className = 'greeting';
  const words = document.createElement('span');
  // On its own, so a right-to-left name does not move the comma.
  const name = document.createElement('bdi');
  root.append(words, name);
  host.append(root);

  let username = '';
  function render() {
    const who = nameToGreet(getState().settings.name, username);
    const hour = clockHour();
    // Nothing sits behind the words, so they go dark over the bright pond of the day.
    root.classList.toggle('is-day', daylight(hour).night < 0.2);
    words.textContent = greetingFor(hour) + (who ? ', ' : '');
    name.textContent = who;
    root.title = who;
  }
  render();
  platform.userName().then(
    (found) => {
      username = found;
      render();
    },
    (err) => console.error('Could not read the username', err),
  );

  const timer = setInterval(render, 30_000);
  const off = subscribe(render);
  return () => {
    clearInterval(timer);
    off();
    root.remove();
  };
}
