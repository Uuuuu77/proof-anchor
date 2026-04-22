import type { ProofData } from "@/data/proofData";

export const exportProofToPdf = async (
  data: ProofData,
  includeEndured = false,
  displayName = "John Njuguna",
) => {
  const { default: jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;
  let y = 44;

  const ensureSpace = (height: number) => {
    if (y + height > pageHeight - 18) {
      doc.addPage();
      y = 24;
    }
  };

  const addText = (text: string, size: number, bold = false, color: [number, number, number] = [34, 34, 34]) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, contentWidth);
    const lineHeight = size <= 8 ? 4 : 5;
    ensureSpace(lines.length * lineHeight + 2);
    doc.text(lines, margin, y);
    y += lines.length * lineHeight;
  };

  const addGap = (size = 6) => {
    y += size;
  };

  const renderSection = (title: string, items: string[]) => {
    addGap(6);
    addText(title, 12, true, [35, 67, 53]);
    addGap(2);
    items.forEach((line) => {
      addText(line, 8);
      addGap(2);
    });
  };

  doc.setFillColor(125, 156, 136);
  doc.rect(0, 0, pageWidth, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("PROOF FILE", margin, 12);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text(displayName, margin, 20);

  renderSection("Built", data.built.map((item) => `• ${item.title} (${item.date})\n  ${item.description}`));
  renderSection("Learned", data.learned.map((item) => `✓ ${item}`));
  renderSection("Shipped", data.shipped.map((item) => `• ${item.title} (${item.date})`));
  if (includeEndured) {
    renderSection("Endured", data.endured.map((item) => `• ${item}`));
  }

  const totalPages = doc.getNumberOfPages();
  const footerDate = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 120);
    doc.text(`Confidential — ${footerDate}`, margin, pageHeight - 8);
    doc.text(`Page ${page} of ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: "right" });
  }

  doc.save("proof-file.pdf");
};
