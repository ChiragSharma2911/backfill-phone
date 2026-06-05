import ExcelJS from 'exceljs';
import nodemailer from 'nodemailer';
import path from 'path';

export async function generateAndEmailReport(updated, failed) {
    const workbook = new ExcelJS.Workbook();

    // Tab 1 - Updated
    const updatedSheet = workbook.addWorksheet('Updated');
    updatedSheet.columns = [
        { header: 'Customer ID', key: 'id', width: 25 },
        { header: 'Name', key: 'name', width: 25 },
        { header: 'Email', key: 'email', width: 30 },
        { header: 'Raw Phone', key: 'rawPhone', width: 20 },
        { header: 'Formatted Phone', key: 'formattedPhone', width: 20 },
        { header: 'Country', key: 'country', width: 10 },
    ];
    updatedSheet.addRows(updated);

    // Tab 2 - Not Updated
    const failedSheet = workbook.addWorksheet('Not Updated');
    failedSheet.columns = [
        { header: 'Customer ID', key: 'id', width: 25 },
        { header: 'Name', key: 'name', width: 25 },
        { header: 'Email', key: 'email', width: 30 },
        { header: 'Raw Phone', key: 'rawPhone', width: 20 },
        { header: 'Country', key: 'country', width: 10 },
        { header: 'Failure Reason', key: 'reason', width: 40 },
    ];
    failedSheet.addRows(failed);

    // Style headers
    [updatedSheet, failedSheet].forEach(sheet => {
        sheet.getRow(1).font = { bold: true };
        sheet.getRow(1).fill = {
            type: 'pattern', pattern: 'solid',
            fgColor: { argb: 'FFD9EAD3' }
        };
    });

    const filePath = path.resolve('phone_backfill_report.xlsx');
    await workbook.xlsx.writeFile(filePath);
    console.log(`✅ Report saved: ${filePath}`);

    // Email it
    const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT),
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });

    await transporter.sendMail({
        from: process.env.SMTP_USER,
        to: process.env.REPORT_EMAIL,
        subject: `📊 Phone Backfill Report — ${new Date().toDateString()}`,
        text: `Updated: ${updated.length} customers\nNot Updated: ${failed.length} customers\n\nSee attached report.`,
        attachments: [{ filename: 'phone_backfill_report.xlsx', path: filePath }],
    });

    console.log(`📧 Report emailed to ${process.env.REPORT_EMAIL}`);
}
