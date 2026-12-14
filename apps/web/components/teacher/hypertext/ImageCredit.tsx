export type ImageCreditData = {
  title: string;
  creator: string;
  creatorUrl: string | null;
  source: string;
  sourceUrl: string;
  licenseLabel: string;
  licenseUrl: string;
};

export type SavedImageCredit = ImageCreditData & { alt: string };
export type OnlineImageResult = {
  id: string;
  thumbnail: string;
  selection: string;
  credit: ImageCreditData;
};

export function ImageCredit({
  credit,
  optimized,
}: {
  credit: ImageCreditData;
  optimized?: boolean;
}) {
  return (
    <small>
      <a href={credit.sourceUrl} target="_blank" rel="noopener noreferrer">
        {credit.title}
      </a>
      {" · "}
      {credit.creatorUrl && credit.creator ? (
        <a href={credit.creatorUrl} target="_blank" rel="noopener noreferrer">
          {credit.creator}
        </a>
      ) : (
        credit.creator || "Autor no indicado"
      )}
      {" · "}
      {credit.source}
      {" · "}
      <a href={credit.licenseUrl} target="_blank" rel="noopener noreferrer">
        {credit.licenseLabel}
      </a>
      {optimized && " · Optimizada a WebP"}
    </small>
  );
}
