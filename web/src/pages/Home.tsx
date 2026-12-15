import { Link } from "react-router-dom";
import { Uploader } from "../components/Uploader";
import { useApp } from "../lib/app-state";
import { formatMoney } from "../lib/format";
import { useTitle } from "../lib/hooks";

const STEPS = [
  {
    title: "Upload or connect",
    text: "Add a recording from your phone or camera, or paste the URL of a live stream.",
  },
  {
    title: "Choose what to count",
    text: "Pick from common objects, search thousands of types, or describe what you're looking for.",
  },
  {
    title: "Review and export",
    text: "Play back the video with every object outlined, draw counting lines and zones, then export a report.",
  },
];

const FAQ = [
  {
    q: "How does it avoid counting the same thing twice?",
    a: "Each object is followed from frame to frame and given an ID. A car that stays in view for a minute is one car, and it counts once per line or zone it passes through.",
  },
  {
    q: "Can I change my counting lines after processing?",
    a: "Yes. Detection and tracking run once. Lines and zones are applied to the stored tracks, so the counts update as soon as you move or redraw them, with no extra charge.",
  },
  {
    q: "What happens to my videos?",
    a: "They're stored privately and only you, or people you share the results link with, can see them. Free results are kept for 7 days and paid results for 30 to 90 days, then deleted.",
  },
  {
    q: "Which videos work best?",
    a: "A steady camera with a clear view. Phone recordings, CCTV exports and drone footage all work. For small or distant objects, use High detail.",
  },
];

export const Home = () => {
  useTitle(null);
  const { config } = useApp();
  const free = config?.plans.find((p) => p.id === "free");
  const starter = config?.plans.find((p) => p.id === "starter");
  const ppv = config?.pay_per_video;

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-text">
            <h1>Count people, vehicles and objects in video</h1>
            <p className="hero-lead">
              Upload a recording or connect a live camera. Tallyframe finds and follows every object frame by frame, so
              each one counts once. Draw lines and zones to count crossings and visits.
            </p>
            <ul className="hero-points">
              <li>Check every count against the video</li>
              <li>Counts by type, direction and time of day</li>
              <li>Export to PDF, CSV or JSON, or use the API</li>
            </ul>
            {free && starter && ppv && (
              <p className="hero-price">
                Free for videos up to {Math.round(free.max_video_seconds / 60)} minute. Plans from{" "}
                {formatMoney(starter.price_cents)}/month, or {formatMoney(ppv.minimum_cents)} per video with no account.{" "}
                <Link to="/pricing">See pricing</Link>
              </p>
            )}
          </div>
          <div className="hero-upload card">
            <Uploader />
          </div>
        </div>
      </section>

      <section className="section section-muted">
        <div className="container">
          <figure className="product-shot">
            <img
              src="/images/results.webp"
              alt="Results page showing a parking lot video with each person and car outlined, counting lines, a zone and running counts."
              width={1366}
              height={836}
              loading="lazy"
            />
          </figure>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title">How it works</h2>
          <ol className="steps">
            {STEPS.map((step, i) => (
              <li key={step.title} className="step">
                <span className="step-number" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{step.title}</h3>
                <p className="muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section section-muted">
        <div className="container">
          <h2 className="section-title">What you can count</h2>
          <div className="model-grid">
            <div className="card card-body">
              <h3>Everyday objects</h3>
              <p className="muted">
                People, cars, trucks, buses, bikes, animals and 70 other common things. The best choice for traffic and
                footfall.
              </p>
            </div>
            <div className="card card-body">
              <h3>Broad catalog</h3>
              <p className="muted">
                Search more than 4,500 object types, from forklifts and traffic cones to shopping carts and boats.
              </p>
            </div>
            <div className="card card-body">
              <h3>Describe it</h3>
              <p className="muted">
                Type what you're looking for in plain words, like "person with a stroller" or "white van".
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container faq-grid">
          <h2 className="section-title">Questions</h2>
          <dl className="faq">
            {FAQ.map((item) => (
              <div key={item.q} className="faq-item">
                <dt>{item.q}</dt>
                <dd className="muted">{item.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="section section-cta">
        <div className="container cta-inner">
          <div>
            <h2>Try it on your own video</h2>
            <p className="muted">Your first minutes are free every month. No card needed.</p>
          </div>
          <div className="row">
            <Link className="btn btn-primary btn-lg" to="/new">
              Start a count
            </Link>
            <Link className="btn btn-lg" to="/pricing">
              Compare plans
            </Link>
          </div>
        </div>
      </section>
    </>
  );
};
