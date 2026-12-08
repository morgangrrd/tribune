export default function LegacyDocument({ markup }) {
  return <div id="legacy-app" dangerouslySetInnerHTML={{ __html: markup }} />;
}