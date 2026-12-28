// Care is simulated on an absolute timeline, independent of how often the UI
// or browser timer runs. Boundaries (hotel expiry, battery and need thresholds)
// split that timeline; health is never charged retroactively for an entire gap.
const HOUR = 3600000;
const EPS = 1e-9;
const MAX_AUTO_HOURS = 72;
const WALK_COOLDOWN = 60_000;
const clamp = value => Math.max(0, Math.min(100, value));

export function refillDevice(house, device, now = Date.now()) {
  if (house?.[device]) house[device + 'Until'] = now + MAX_AUTO_HOURS * HOUR;
}

export function remainingDeviceHours(house, device, now = Date.now()) {
  return house?.[device] ? Math.max(0, (Number(house[device + 'Until']) - now) / HOUR) || 0 : 0;
}

export function recordParkVisit(pet, previousView, now = Date.now()) {
  if (!pet || pet.missing || pet.location === 'hotel' || previousView === 'park') return false;
  if (Number.isFinite(pet.lastWalkAt) && now >= pet.lastWalkAt && now - pet.lastWalkAt < WALK_COOLDOWN) return false;
  // A backwards system-clock adjustment should not block all future walks.
  pet.lastWalkAt = now;
  pet.needs.mood = clamp(pet.needs.mood + 7);
  return true;
}

export function simulate(state, {from, to, offline = false}) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return;
  const pets = state.pets, houses = state.houses;
  const total = (to - from) / HOUR;
  const hoursAt = ms => (ms - from) / HOUR;
  let elapsed = 0;

  // New fields are optional in pre-0.2.9 saves. Initialize once at the start
  // of the saved interval; subsequent ticks keep the same expiry.
  for (const house of houses) {
    for (const device of ['feeder', 'waterer']) {
      const field = device + 'Until';
      if (house[device] && !Number.isFinite(house[field])) refillDevice(house, device, from);
    }
  }
  for (const pet of pets) {
    if (!offline || !Number.isFinite(pet.absenceHours) || pet.absenceHours < 0) pet.absenceHours = 0;
  }
  if (!total) return;

  // Every iteration reaches the next discontinuity in a rate, so even years
  // away take only a few events per pet, not one iteration per hour.
  while (elapsed < total) {
    let next = total;
    const boundary = value => {
      if (value > elapsed + EPS && value < next) next = value;
    };
    const staying = new Set();

    for (const pet of pets) {
      const expiry = hoursAt(pet.hotelUntil);
      if (pet.hotelUntil && expiry > elapsed + EPS) {
        staying.add(pet);
        pet.location = 'hotel';
        pet.absenceHours = 0;
        Object.assign(pet.needs, {food:98, water:98, mood:95, clean:92});
        boundary(expiry);
      } else if (pet.location === 'hotel' || pet.hotelUntil) {
        pet.location = 'home';
        pet.hotelUntil = 0;
      }
    }

    // Devices maintain the bowl only while the pet can actually reach it.
    // The device expires once on a house timeline, not anew on every tick.
    const devices = pet => {
      const house = houses[pet.house];
      return ['feeder', 'waterer'].map(device => {
        const expiry = hoursAt(house?.[device + 'Until']);
        return !!(house?.[device] && expiry > elapsed + EPS && pet.location === 'home' && !pet.missing);
      });
    };
    for (const pet of pets) {
      if (staying.has(pet)) continue;
      const [food, water] = devices(pet);
      if (food) pet.needs.food = Math.max(pet.needs.food,85);
      if (water) pet.needs.water = Math.max(pet.needs.water,85);
      // The boundary itself is inclusive: crossing a threshold by a tiny
      // rounding amount cannot defer the event until the next UI tick.
      if (offline && pet.absenceHours >= 24-EPS && pet.needs.mood <= 26+EPS &&
          (pet.needs.food <= 20+EPS || pet.needs.water <= 20+EPS)) pet.missing = true;
    }

    const rates = new Map();
    for (const pet of pets) {
      if (staying.has(pet)) continue;
      const house = houses[pet.house], [food,water] = devices(pet);
      if (food) boundary(hoursAt(house.feederUntil));
      if (water) boundary(hoursAt(house.watererUntil));
      const companion = !pet.missing && pet.location==='home' && pets.some(q =>
        q !== pet && q.house===pet.house && !q.missing && q.location==='home' && !staying.has(q));
      const r = {food:food?0:2.7,water:water?0:3.1,clean:1.3,
        mood:companion?.7:pet.trait==='Независимый'?1.25:2.5};
      const needs = pet.needs;
      const unhealthy = Object.keys(r).some(k => needs[k] < 25 || (r[k] > 0 && needs[k] <= 25+EPS));
      rates.set(pet, {r, health:unhealthy?-1.4:.3});

      for (const [k, thresholds] of [['food',[25,20]],['water',[25,20]],['clean',[25]],['mood',[26,25]]]) {
        if (r[k] > 0) for (const threshold of thresholds) {
          if (needs[k] > threshold+EPS) boundary(elapsed + (needs[k]-threshold)/r[k]);
        }
      }
      if (offline && pet.absenceHours < 24-EPS) boundary(elapsed + 24-pet.absenceHours);
    }

    const dt = next-elapsed;
    for (const pet of pets) {
      if (staying.has(pet)) {
        pet.needs.health = clamp(pet.needs.health + dt*3);
      } else {
        const {r, health} = rates.get(pet);
        for (const k of Object.keys(r)) pet.needs[k] = clamp(pet.needs[k]-dt*r[k]);
        pet.needs.health = clamp(pet.needs.health + dt*health);
        if (offline) pet.absenceHours += dt;
        // Handle a threshold reached exactly at the end of the last segment,
        // so an interval ending on the event has the same state as a longer one.
        if (offline && pet.absenceHours >= 24-EPS && pet.needs.mood <= 26+EPS &&
            (pet.needs.food <= 20+EPS || pet.needs.water <= 20+EPS)) pet.missing = true;
      }
      pet.age = Math.min(18, pet.age + dt/(24*30*12));
    }
    elapsed = next;
  }
  // An expiry exactly at 'to' is visible immediately (not on the next tick).
  for (const pet of pets) {
    if (pet.location==='hotel' && pet.hotelUntil <= to) {
      pet.location='home';pet.hotelUntil=0;
    }
  }
}
