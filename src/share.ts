export function grokLink(id: string, bot = "") {
  if (!/^\d+$/.test(id)) throw Error("Invalid LinkedIn ID");
  const message =
    "Please apply to this job using my usual application workflow. https://www.linkedin.com/jobs/view/" +
    id +
    "/";
  const target = bot.trim().split(/[?#]/)[0].split("/").filter(Boolean).pop();
  return (
    "grokbot://app/v1/prompt?" +
    (target ? "id=" + encodeURIComponent(target) + "&" : "") +
    "text=" +
    encodeURIComponent(message)
  );
}
