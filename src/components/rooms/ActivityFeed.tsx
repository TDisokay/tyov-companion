import type { NavigationRoll } from "../../domain/types";
import { Empty } from "../ui/primitives";
/** Display-only DTO: build on the server from authorized public events, never private journal payloads. */
export interface ActivityItem {
  id: string;
  actor: string;
  description: string;
  timeLabel: string;
  roll?: NavigationRoll;
}
export function ActivityFeed({ items }: { items: readonly ActivityItem[] }) {
  return (
    <section className="activity-feed" aria-label="Activity log">
      <p className="eyebrow">The passing hours</p>
      <h2>Recent traces</h2>
      <ol aria-live="polite" aria-relevant="additions">
        {items.map((item) => (
          <li key={item.id}>
            <span className="activity-dot" aria-hidden="true" />
            <div>
              <strong>{item.actor}</strong>
              <p>{item.description}</p>
              {item.roll && (
                <div className="dice-line" aria-label="Dice result">
                  <span>
                    d10 <b>{item.roll.d10}</b>
                  </span>
                  {item.roll.kind === "2d10-d6" && (
                    <span>
                      + d10 <b>{item.roll.d10Extra}</b>
                    </span>
                  )}
                  <span>
                    − d6 <b>{item.roll.d6}</b>
                  </span>
                  <span>
                    ={" "}
                    <b>
                      {item.roll.d10 +
                        (item.roll.kind === "2d10-d6"
                          ? item.roll.d10Extra
                          : 0) -
                        item.roll.d6}
                    </b>
                  </span>
                </div>
              )}
              <small>{item.timeLabel}</small>
            </div>
          </li>
        ))}
      </ol>
      {!items.length && <Empty>The record is quiet.</Empty>}
    </section>
  );
}
