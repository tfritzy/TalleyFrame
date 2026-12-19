export interface Faq {
  q: string;
  a: string;
}

export const FAQS: Faq[] = [
  {
    q: "What can Tallyframe count?",
    a: "People, vehicles, bikes, buses, motorcycles, dogs, cats, birds, boats, trains, planes and suitcases.",
  },
  {
    q: "What details do I get about each vehicle and person?",
    a: "Each vehicle gets a type and a color, like a white SUV or a red box truck, and is marked if it's a taxi, a work vehicle, an emergency vehicle or towing a trailer. Each person is marked as an adult or a child, how they're getting around, and whether they have a stroller, a dog or a safety vest. Details show in the report and the CSV. When something is too far away or blurry, it's counted as Couldn't tell.",
  },
  {
    q: "How accurate are the counts?",
    a: "It depends on the video. Counts are most reliable on clear daytime video from a camera that is high, angled down and still, like a security camera, with objects that cross the line one at a time. Straight-down drone or aerial footage isn't supported, because cars and people seen from directly above are often missed. Accuracy drops when objects are small, hidden behind each other, or in the dark. Every count comes with a playback that shows each box and crossing, so you can check any number yourself.",
  },
  {
    q: "What does the Small or distant objects option do?",
    a: "Normally we look at 10 frames a second at normal resolution, which suits most traffic and people counts. With Small or distant objects turned on, we look at every frame at twice the resolution, which helps with small or fast objects far from the camera. It counts as three times the length of video.",
  },
  {
    q: "How much does it cost?",
    a: "Your first hour of video each month is free. After that, counting costs $2 per hour of video, paid when you start a count. The smallest charge is $1, and any minutes it covers that your video doesn't use stay on your account for your next count. There's no subscription. A count can cover up to 24 hours of video.",
  },
  {
    q: "How is the length of a video counted?",
    a: "We count the length of the part of the video you choose, rounded up to the next tenth of a minute. A 10-minute video counts as 10 minutes, or 30 with Small or distant objects turned on. You can trim a video to count only part of it.",
  },
  {
    q: "What happens if a count fails?",
    a: "Your free time comes back and any payment is refunded automatically, and we email you with what went wrong and what to try.",
  },
  {
    q: "Do I need an account?",
    a: "You can upload a video and set up your count without one. You need a free account to start the count, so we can save your results and email you when they're ready.",
  },
  {
    q: "How long do you keep my videos and results?",
    a: "With an account, we keep your uploaded video and the playback for 30 days, and your counts and results until you delete them. Videos uploaded without an account are deleted after 24 hours. You can delete any count or your whole account at any time.",
  },
  {
    q: "Can I change the lines after a count finishes?",
    a: "Yes. Move, add or remove lines and areas on the results page and the counts update right away, at no extra cost.",
  },
  {
    q: "Which video files work?",
    a: "MP4, MOV, MKV, AVI, WebM and most other common formats, up to 50 GB. Phone video works well.",
  },
  {
    q: "Can I use the API?",
    a: "Yes. Every account can create API keys and upload videos, start counts and download results from its own code. Usage is billed the same way as in the app.",
  },
  {
    q: "Is my video private?",
    a: "Yes. Your video and results are only visible to you unless you turn on a share link, which you can turn off at any time. We don't use your video to train models.",
  },
];
