import { Link } from "react-router-dom";
import { useSession } from "../lib/session";

export const Home = () => {
  const { config, user } = useSession();
  const free = config?.plans.find((plan) => plan.id === "free");
  const single = config?.single_video;
  return (
    <div className="stack">
      <section className="hero">
        <h1>Count the cars, people and animals in your videos</h1>
        <p>Upload a video or connect a camera stream. You get totals for each type, counts over time, and counts across any line or area you draw.</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <Link className="button primary" to={user ? "/app" : "/login"}>{user ? "Go to your videos" : "Try it free"}</Link>
          <Link className="button" to="/single">Pay for one video</Link>
        </div>
        {free && <p className="small muted" style={{ marginTop: 14 }}>The free test run covers {free.monthly_minutes} minutes a month, on clips up to {free.max_video_minutes} minute.</p>}
      </section>

      <section className="grid grid-3">
        <div className="card feature">
          <h3>Thousands of things</h3>
          <p className="muted">80 everyday types out of the box, more than 4,500 in the broad catalog, or describe your own, like "red car" or "shopping cart".</p>
        </div>
        <div className="card feature">
          <h3>Lines and zones</h3>
          <p className="muted">Draw a line to count what crosses it in each direction, or an area to see how many went in and how long they stayed. Change them any time without waiting.</p>
        </div>
        <div className="card feature">
          <h3>Reports you can share</h3>
          <p className="muted">A clean report with totals, a timeline, peak moments and keyframes. Save it as a PDF, or download CSV and JSON.</p>
        </div>
      </section>

      <section className="card">
        <h2>How it works</h2>
        <ol className="muted" style={{ paddingLeft: 20, margin: 0 }}>
          <li>Upload a video, or paste a live stream link on a paid plan.</li>
          <li>Choose what to count. Everyday objects suit most videos.</li>
          <li>Open the results, draw lines or zones, and export the report.</li>
        </ol>
        {single?.enabled && (
          <p className="muted" style={{ marginTop: 12, marginBottom: 0 }}>
            No subscription needed: one video costs {single.cents_per_minute} cents a minute, with a ${(single.minimum_cents / 100).toFixed(0)} minimum.
          </p>
        )}
      </section>
    </div>
  );
};
