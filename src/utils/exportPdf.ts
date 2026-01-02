import jsPDF from "jspdf";
import type { ProofData } from "@/data/proofData";

export const exportProofToPdf = (data: ProofData, includeEndured: boolean = false) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const addText = (text: string, fontSize: number, isBold = false, color: [number, number, number] = [30, 30, 30]) => {
    doc.setFontSize(fontSize);
    doc.setFont("helvetica", isBold ? "bold" : "normal");
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, contentWidth);
    
    // Check if we need a new page
    const lineHeight = fontSize * 0.5;
    if (y + lines.length * lineHeight > doc.internal.pageSize.getHeight() - margin) {
      doc.addPage();
      y = margin;
    }
    
    doc.text(lines, margin, y);
    y += lines.length * lineHeight + 2;
  };

  const addSection = (title: string, subtitle: string) => {
    y += 8;
    addText(title, 16, true);
    addText(`"${subtitle}"`, 10, false, [100, 100, 100]);
    y += 4;
  };

  const addDivider = () => {
    doc.setDrawColor(200, 200, 200);
    doc.line(margin, y, pageWidth - margin, y);
    y += 6;
  };

  // Header
  addText("Proof File", 24, true);
  addText("Evidence compounds. Doubt fades.", 11, false, [100, 100, 100]);
  y += 4;
  addDivider();

  // Built Section
  addSection("Built", "Things I have created from zero.");
  data.built.forEach((item) => {
    addText(`• ${item.title}`, 11, true);
    addText(item.description, 10, false, [60, 60, 60]);
    addText(item.date, 9, false, [120, 120, 120]);
    y += 2;
  });

  // Learned Section
  addSection("Learned", "Hard things I now understand.");
  data.learned.forEach((item) => {
    addText(`✓ ${item}`, 10);
  });

  // Shipped Section
  addSection("Shipped", "Things that touched reality.");
  data.shipped.forEach((item) => {
    addText(`• ${item.title} — ${item.date}`, 10);
  });

  // Endured Section (optional)
  if (includeEndured) {
    addSection("Endured", "Evidence of resilience.");
    data.endured.forEach((item) => {
      addText(`• ${item}`, 10);
    });
  }

  // Footer
  y += 10;
  addDivider();
  const date = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  addText(`Generated ${date}`, 9, false, [150, 150, 150]);

  // Save
  doc.save("proof-file.pdf");
};
