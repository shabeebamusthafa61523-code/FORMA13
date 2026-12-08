import Client from '../models/client.model.js';
import ClientLead from '../models/clientLead.model.js';
import FabricationJob from '../models/fabricationJob.model.js';
import { syncQuotationToSales, deleteEntireJobFinancials } from './fabricationAccountsSync.service.js';

export const isConfirmedLeadStatus = (status) => {
  return ['confirm', 'confirmed', 'converted'].includes(String(status || '').trim().toLowerCase());
};

const resolveLeadConfirmationDate = (lead, fallback = new Date()) => {
  if (lead?.convertedAt) {
    const parsed = new Date(lead.convertedAt);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return new Date(fallback);
};

export const generateClientId = async () => {
  const currentYear = new Date().getFullYear();
  const prefix = `CLI-${currentYear}-`;
  
  // Find latest client created this year by clientId sequence
  const latestClient = await Client.findOne({ clientId: { $regex: `^${prefix}` } })
    .sort({ clientId: -1 })
    .exec();

  if (!latestClient || !latestClient.clientId) {
    return `${prefix}0001`;
  }

  const parts = latestClient.clientId.split('-');
  const seq = parseInt(parts[2], 10) || 0;
  const nextSeq = String(seq + 1).padStart(4, '0');
  return `${prefix}${nextSeq}`;
};

/**
 * Creates or synchronizes a Client record from a confirmed ClientLead.
 * Uses the status-confirmation timestamp (`convertedAt`) as `clientDate`.
 */
export const syncLeadToClient = async (lead, currentUserId, options = {}) => {
  try {
    if (!lead) return null;

    const isConfirmed = isConfirmedLeadStatus(lead.status);
    if (!isConfirmed && !lead.convertedToClient) {
      return null;
    }

    const confirmedDate = resolveLeadConfirmationDate(lead);

    let client = null;
    if (lead.convertedToClient) {
      client = await Client.findById(lead.convertedToClient);
    }
    const cleanPhone = String(lead.phone || '').trim();
    if (!client && cleanPhone) {
      client = await Client.findOne({
        $or: [
          { phone: cleanPhone },
          { phone: cleanPhone.replace(/\D/g, '') }
        ]
      });
    }
    const cleanEmail = String(lead.email || '').trim().toLowerCase();
    if (!client && cleanEmail) {
      client = await Client.findOne({ email: cleanEmail });
    }

    if (!client) {
      const clientId = await generateClientId();
      const rawPhone = cleanPhone || 'N/A';
      const safeEmail = cleanEmail || `${(cleanPhone.replace(/[^0-9]/g, '') || String(Date.now()))}@client.fabtec.com`;

      client = new Client({
        companyName: (lead.companyName || lead.leadName || 'Valued Client').trim(),
        clientName: (lead.leadName || lead.companyName || 'Valued Client').trim(),
        clientId,
        phone: rawPhone,
        email: safeEmail,
        city: lead.city || '',
        address: lead.city || '',
        status: 'Active',
        notes: lead.remarks || (lead.interestedService ? `Interested in: ${lead.interestedService}` : ''),
        leadSource: lead.source || 'Client Leads',
        clientDate: confirmedDate,
        createdBy: currentUserId || lead.createdBy
      });
      await client.save();
    } else {
      let updated = false;
      const targetName = (lead.leadName || lead.companyName || '').trim();
      const targetCompany = (lead.companyName || lead.leadName || '').trim();

      if (targetName && client.clientName !== targetName) {
        client.clientName = targetName;
        updated = true;
      }
      if (targetCompany && client.companyName !== targetCompany) {
        client.companyName = targetCompany;
        updated = true;
      }
      if (cleanPhone && client.phone !== cleanPhone) {
        client.phone = cleanPhone;
        updated = true;
      }
      if (cleanEmail && client.email !== cleanEmail) {
        client.email = cleanEmail;
        updated = true;
      }
      if (client.status !== 'Active') {
        client.status = 'Active';
        updated = true;
      }
      if (options.isNewConfirmation) {
        client.clientDate = confirmedDate;
        updated = true;
      }
      if (updated) {
        await client.save();
      }
    }

    // Cascade update to any existing Workspace FabricationJobs
    if (client && client._id) {
      await FabricationJob.updateMany(
        { client: client._id },
        {
          $set: {
            clientName: client.clientName,
            clientPhone: client.phone,
            clientEmail: client.email || ''
          }
        }
      );

      // Auto-transfer quotation from Lead to FabricationJob so it's immediately present under Client & Workspace
      await syncLeadQuotationToJob(lead, client, currentUserId, options);
    }

    return client;
  } catch (err) {
    console.error('Error syncing lead to client:', err);
    return null;
  }
};

/**
 * Propagates updates from a ClientLead (e.g., name, company, phone, email)
 * to the corresponding Client in the Clients Directory and to all Workspace FabricationJobs.
 */
export const syncLeadChangesToClientsAndWorkspace = async (lead, currentUserId, options = {}) => {
  try {
    if (!lead) return null;

    const isConfirmed = isConfirmedLeadStatus(lead.status);

    // If the lead is not confirmed, it MUST NOT create or show a job in Workspace!
    if (!isConfirmed) {
      // If an unconfirmed job was previously created in Workspace (e.g. Quotation Stage), remove it
      const clientId = lead.convertedToClient;
      const cleanPhone = String(lead.phone || '').trim();
      const jobQuery = {
        $or: [
          ...(clientId ? [{ client: clientId }] : []),
          ...(cleanPhone ? [{ clientPhone: cleanPhone }] : [])
        ],
        status: 'Quotation Stage'
      };

      if (clientId || cleanPhone) {
        const rogueJobs = await FabricationJob.find(jobQuery);
        for (const rj of rogueJobs) {
          await FabricationJob.findByIdAndDelete(rj._id);
          try {
            await deleteEntireJobFinancials(rj.jobId);
          } catch (e) {
            console.warn('Financial cleanup warning:', e.message);
          }
        }
      }
      return null;
    }

    let client = null;
    if (lead.convertedToClient) {
      client = await Client.findById(lead.convertedToClient);
    }
    const cleanPhone = String(lead.phone || '').trim();
    if (!client && cleanPhone) {
      client = await Client.findOne({
        $or: [
          { phone: cleanPhone },
          { phone: cleanPhone.replace(/\D/g, '') }
        ]
      });
    }
    const cleanEmail = String(lead.email || '').trim().toLowerCase();
    if (!client && cleanEmail) {
      client = await Client.findOne({ email: cleanEmail });
    }

    if (!client) {
      client = await syncLeadToClient(lead, currentUserId, options);
    }
    if (!client) return null;

    const confirmedDate = resolveLeadConfirmationDate(lead);

    // Client exists - propagate updated fields
    const targetClientName = (lead.leadName || lead.companyName || '').trim();
    const targetCompanyName = (lead.companyName || lead.leadName || '').trim();

    let clientUpdated = false;
    if (targetClientName && client.clientName !== targetClientName) {
      client.clientName = targetClientName;
      clientUpdated = true;
    }
    if (targetCompanyName && client.companyName !== targetCompanyName) {
      client.companyName = targetCompanyName;
      clientUpdated = true;
    }
    if (cleanPhone && client.phone !== cleanPhone) {
      client.phone = cleanPhone;
      clientUpdated = true;
    }
    if (cleanEmail && client.email !== cleanEmail) {
      client.email = cleanEmail;
      clientUpdated = true;
    }
    if (client.status !== 'Active') {
      client.status = 'Active';
      clientUpdated = true;
    }
    if (options.isNewConfirmation) {
      client.clientDate = confirmedDate;
      clientUpdated = true;
    }

    if (clientUpdated) {
      await client.save();
    }

    // Ensure lead points to this client
    if (!lead.convertedToClient && client._id) {
      lead.convertedToClient = client._id;
      lead.convertedAt = lead.convertedAt || confirmedDate;
      await ClientLead.findByIdAndUpdate(lead._id, {
        convertedToClient: client._id,
        convertedAt: lead.convertedAt
      });
    }

    // Cascade update to all Workspace FabricationJobs
    await FabricationJob.updateMany(
      { client: client._id },
      {
        $set: {
          clientName: client.clientName,
          clientPhone: client.phone,
          clientEmail: client.email || ''
        }
      }
    );

    // Auto-transfer quotation from Lead to FabricationJob so it's immediately present under Workspace in MongoDB
    await syncLeadQuotationToJob(lead, client, currentUserId, options);

    return client;
  } catch (err) {
    console.error('Error syncing lead changes to clients and workspace:', err);
    return null;
  }
};

/**
 * Automatically carries over the quotation created on a ClientLead into the
 * client's Workspace FabricationJob upon confirmation/conversion, and ensures
 * a Workspace FabricationJob exists even if quotation items are not yet populated.
 */
export const syncLeadQuotationToJob = async (lead, client, currentUserId, options = {}) => {
  try {
    if (!lead || !client) return null;

    const isLeadConfirmed = isConfirmedLeadStatus(lead.status);
    if (!isLeadConfirmed) {
      // ONLY confirmed leads can create or sync to a FabricationJob in Workspace!
      return null;
    }

    const confirmedDate = resolveLeadConfirmationDate(lead, client.clientDate || new Date());

    let job = await FabricationJob.findOne({ client: client._id });
    if (!job && client.phone) {
      job = await FabricationJob.findOne({ clientPhone: client.phone });
    }

    const qItems = lead.quotation?.items;
    const hasQuotationItems = Array.isArray(qItems) && qItems.length > 0;

    const mappedQuotationItems = hasQuotationItems ? qItems.map(it => ({
      description: it.description || 'Quotation Item',
      material: it.material || '',
      quantity: Number(it.quantity) || 1,
      unit: it.unit || 'Sq.Ft',
      unitPrice: Number(it.unitPrice || it.rate) || 0,
      discountType: it.discountType || 'fixed',
      discountValue: Number(it.discountValue) || 0,
      discountAmount: Number(it.discountAmount) || 0,
      amount: Number(it.amount) || ((Number(it.quantity) || 1) * (Number(it.unitPrice || it.rate) || 0)),
      notes: it.notes || '',
      subItems: Array.isArray(it.subItems) ? it.subItems.map(s => ({
        title: s.title || '',
        quantity: Number(s.quantity) || 1,
        unit: s.unit || 'Nos',
        unitPrice: Number(s.unitPrice) || 0,
        price: Number(s.price) || 0,
        notes: s.notes || ''
      })) : []
    })) : [];

    if (!job) {
      const currentYear = new Date().getFullYear();
      const prefix = `FAB-${currentYear}-`;
      const latestJob = await FabricationJob.findOne({ jobId: { $regex: `^${prefix}` } })
        .sort({ jobId: -1 })
        .exec();

      let nextSeq = 1;
      if (latestJob && latestJob.jobId) {
        const parts = latestJob.jobId.split('-');
        const seq = parseInt(parts[2], 10);
        if (!isNaN(seq)) nextSeq = seq + 1;
      }
      const jobId = `${prefix}${String(nextSeq).padStart(4, '0')}`;

      job = new FabricationJob({
        jobId,
        jobTitle: lead.interestedService || lead.quotation?.scope || `${client.clientName} - Fabrication Work`,
        client: client._id,
        clientName: client.clientName,
        clientPhone: client.phone,
        clientEmail: client.email || '',
        siteAddress: client.address || lead.city || '',
        status: 'Confirmed / In Progress',
        startDate: confirmedDate,
        quotationItems: mappedQuotationItems,
        quotationDiscount: lead.quotation?.discount || { type: 'fixed', value: 0, amount: 0 },
        terms: lead.quotation?.terms || [],
        notes: `Lead Source: ${lead.source || 'Client Leads'}${lead.quotation?.quotationNo ? ` | Quotation Ref: ${lead.quotation.quotationNo}` : ''}`,
        createdBy: currentUserId || lead.createdBy
      });
      await job.save();
    } else {
      let needsSave = false;
      if (!job.client || String(job.client) !== String(client._id)) {
        job.client = client._id;
        needsSave = true;
      }
      if (client.clientName && job.clientName !== client.clientName) {
        job.clientName = client.clientName;
        needsSave = true;
      }
      if (client.phone && job.clientPhone !== client.phone) {
        job.clientPhone = client.phone;
        needsSave = true;
      }
      if (client.email && job.clientEmail !== client.email) {
        job.clientEmail = client.email;
        needsSave = true;
      }
      if (!job.siteAddress && (client.address || lead.city)) {
        job.siteAddress = client.address || lead.city;
        needsSave = true;
      }
      if (lead.interestedService && !job.jobTitle) {
        job.jobTitle = lead.interestedService;
        needsSave = true;
      }
      if (job.status === 'Quotation Stage') {
        job.status = 'Confirmed / In Progress';
        job.startDate = confirmedDate;
        needsSave = true;
      } else if (options.isNewConfirmation) {
        job.startDate = confirmedDate;
        needsSave = true;
      }

      if (hasQuotationItems) {
        job.quotationItems = mappedQuotationItems;
        if (lead.quotation?.discount) job.quotationDiscount = lead.quotation.discount;
        if (lead.quotation?.terms && lead.quotation.terms.length > 0) job.terms = lead.quotation.terms;
        needsSave = true;
      }

      if (needsSave) {
        await job.save();
      }
    }

    if (job && hasQuotationItems) {
      try {
        await syncQuotationToSales(job);
      } catch (sErr) {
        console.warn('Sync quotation to sales failed on lead conversion:', sErr.message);
      }
    }

    return job;
  } catch (err) {
    console.error('Error syncing lead quotation to job:', err);
    return null;
  }
};

/**
 * Propagates updates from a Client (e.g., clientName, companyName, phone, email)
 * to linked ClientLeads and all Workspace FabricationJobs.
 */
export const syncClientChangesToLeadsAndWorkspace = async (client) => {
  try {
    if (!client || !client._id) return;

    // 1. Cascade update to all FabricationJobs in Workspace
    const jobUpdateFields = {};
    if (client.clientName) jobUpdateFields.clientName = client.clientName;
    if (client.phone) jobUpdateFields.clientPhone = client.phone;
    if (client.email) jobUpdateFields.clientEmail = client.email;
    if (client.clientDate) {
      jobUpdateFields.startDate = new Date(client.clientDate);
    }

    const jobQuery = {
      $or: [
        { client: client._id },
        ...(client.phone ? [{ clientPhone: client.phone }] : [])
      ]
    };

    if (Object.keys(jobUpdateFields).length > 0) {
      await FabricationJob.updateMany(
        jobQuery,
        { $set: jobUpdateFields }
      );

      // Re-sync Quotation to Accounts Income for all updated jobs so sales invoice dates stay harmonized
      try {
        const affectedJobs = await FabricationJob.find(jobQuery);
        for (const j of affectedJobs) {
          await syncQuotationToSales(j);
        }
      } catch (syncErr) {
        console.warn('Warning: syncQuotationToSales failed during client sync:', syncErr.message);
      }
    }

    // 2. Cascade update to linked ClientLead records
    const leadQuery = {
      $or: [
        { convertedToClient: client._id },
        ...(client.phone ? [{ phone: client.phone }] : []),
        ...(client.email ? [{ email: client.email }] : [])
      ]
    };

    const leadUpdateFields = {};
    if (client.clientName) leadUpdateFields.leadName = client.clientName;
    if (client.companyName) leadUpdateFields.companyName = client.companyName;
    if (client.phone) leadUpdateFields.phone = client.phone;
    if (client.email) leadUpdateFields.email = client.email;
    if (client.clientDate) {
      leadUpdateFields.convertedAt = new Date(client.clientDate);
    }

    if (Object.keys(leadUpdateFields).length > 0) {
      await ClientLead.updateMany(
        leadQuery,
        { $set: leadUpdateFields }
      );
    }
  } catch (err) {
    console.error('Error syncing client changes to leads and workspace:', err);
  }
};

/**
 * Auto-syncs ONLY unlinked confirmed client leads (`convertedToClient: null`)
 * so they appear in Workspace and Clients Directory without penalizing normal reads.
 * Uses an in-flight promise mutex so concurrent GET requests never duplicate work.
 */
let activeConfirmedSyncPromise = null;

export const syncAllConfirmedLeadsToClients = async () => {
  if (activeConfirmedSyncPromise) {
    return activeConfirmedSyncPromise;
  }

  activeConfirmedSyncPromise = (async () => {
    try {
      const pendingFilter = {
        convertedToClient: null,
        status: { $in: ['Confirmed', 'Confirm', 'Converted'] }
      };

      const hasUnlinked = await ClientLead.exists(pendingFilter);
      if (!hasUnlinked) {
        return 0;
      }

      const confirmedLeads = await ClientLead.find(pendingFilter);
      let syncedCount = 0;

      for (const lead of (confirmedLeads || [])) {
        lead.status = 'Confirmed';
        lead.convertedAt = lead.convertedAt || lead.updatedAt || lead.leadsReceivedDate || lead.createdAt || new Date();
        const client = await syncLeadToClient(lead, lead.createdBy, { isNewConfirmation: false });
        if (client) {
          lead.convertedToClient = client._id;
          await lead.save();
          syncedCount++;
        }
      }

      return syncedCount;
    } catch (err) {
      console.warn('Auto-sync confirmed leads warning:', err.message);
      return 0;
    } finally {
      activeConfirmedSyncPromise = null;
    }
  })();

  return activeConfirmedSyncPromise;
};

export const syncAllConfirmedLeads = syncAllConfirmedLeadsToClients;

export const fetchClientStats = async () => {
  const totalClients = await Client.countDocuments();
  const activeClients = await Client.countDocuments({ status: 'Active' });
  const enterpriseClients = await Client.countDocuments({ clientType: 'Enterprise' });
  const pendingNDAs = await Client.countDocuments({ ndaStatus: 'Pending' });

  const monthlyRevResult = await Client.aggregate([
    { $match: { status: 'Active' } },
    { $group: { _id: null, totalRevenue: { $sum: '$expectedMonthlyRevenue' } } }
  ]);

  const totalMonthlyRevenue = monthlyRevResult[0]?.totalRevenue || 0;

  return {
    totalClients,
    activeClients,
    enterpriseClients,
    pendingNDAs,
    totalMonthlyRevenue
  };
};
