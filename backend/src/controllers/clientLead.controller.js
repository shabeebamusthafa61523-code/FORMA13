import ClientLead from '../models/clientLead.model.js';
import User from '../models/user.model.js';
import Client from '../models/client.model.js';
import {
  generateClientId,
  isConfirmedLeadStatus,
  syncLeadToClient,
  syncLeadChangesToClientsAndWorkspace
} from '../services/client.service.js';

/**
 * GET /api/v1/client-leads
 * Fetch client leads with filtering, search, and pagination
 */
export const getClientLeads = async (req, res, next) => {
  try {
    const {
      search,
      status,
      priority,
      city,
      assignedTo,
      interestedService,
      startDate,
      endDate,
      page = 1,
      limit = 100
    } = req.query;

    const query = {};

    if (search) {
      query.$or = [
        { leadName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { companyName: { $regex: search, $options: 'i' } },
        { city: { $regex: search, $options: 'i' } }
      ];
    }

    if (status) query.status = status;
    if (priority) query.priority = priority;
    if (city) query.city = { $regex: city, $options: 'i' };
    if (assignedTo) query.assignedTo = assignedTo;
    if (interestedService) query.interestedService = { $regex: interestedService, $options: 'i' };

    if (startDate || endDate) {
      const dateFilter = {};
      if (startDate) dateFilter.$gte = new Date(startDate);
      if (endDate) dateFilter.$lte = new Date(endDate);
      query.$or = [
        { leadsReceivedDate: dateFilter },
        { createdAt: dateFilter }
      ];
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [clientLeads, total] = await Promise.all([
      ClientLead.find(query)
        .populate('assignedTo', 'name email employeeId designation role_id department')
        .populate('createdBy', 'name email')
        .populate('convertedToClient', 'clientId companyName clientName phone email')
        .sort({ leadsReceivedDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      ClientLead.countDocuments(query)
    ]);

    return res.status(200).json({
      success: true,
      data: clientLeads,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (error) {
    console.error('Error in getClientLeads:', error);
    next(error);
  }
};

/**
 * GET /api/v1/client-leads/stats
 * Overview stats for Client Leads
 */
export const getClientLeadStats = async (req, res, next) => {
  try {
    const [
      total,
      newCount,
      contactedCount,
      quotationSentCount,
      confirmedCount,
      lostCount,
      pendingMeetings,
      onboardingCount
    ] = await Promise.all([
      ClientLead.countDocuments(),
      ClientLead.countDocuments({ status: 'New' }),
      ClientLead.countDocuments({ status: 'Contacted' }),
      ClientLead.countDocuments({ status: 'Quotation Sent' }),
      ClientLead.countDocuments({ status: { $in: ['Confirm', 'Confirmed', 'Converted'] } }),
      ClientLead.countDocuments({ status: 'Lost' }),
      ClientLead.countDocuments({ clientMeetingFixed: 'Yes' }),
      ClientLead.countDocuments({ clientOnboarding: 'Yes' })
    ]);

    return res.status(200).json({
      success: true,
      data: {
        total,
        new: newCount,
        contacted: contactedCount,
        quotationSent: quotationSentCount,
        confirmed: confirmedCount,
        converted: confirmedCount,
        lost: lostCount,
        pendingMeetings,
        onboardingCount
      }
    });
  } catch (error) {
    console.error('Error in getClientLeadStats:', error);
    next(error);
  }
};

/**
 * GET /api/v1/client-leads/:id
 */
export const getClientLeadById = async (req, res, next) => {
  try {
    const clientLead = await ClientLead.findById(req.params.id)
      .populate('assignedTo', 'name email employeeId designation role_id department')
      .populate('createdBy', 'name email')
      .populate('convertedToClient', 'clientId companyName clientName phone email');

    if (!clientLead) {
      return res.status(404).json({ success: false, message: 'Client lead not found' });
    }

    return res.status(200).json({ success: true, data: clientLead });
  } catch (error) {
    console.error('Error in getClientLeadById:', error);
    next(error);
  }
};

/**
 * POST /api/v1/client-leads
 */
export const createClientLead = async (req, res, next) => {
  try {
    const currentUserId = req.user?.id || req.user?._id;
    const userObj = await User.findById(currentUserId).populate('departmentId designationId').lean();
    const deptName = String(userObj?.department || userObj?.departmentId?.name || '').toLowerCase().trim();
    const desigName = String(userObj?.designation || userObj?.designationId?.name || '').toLowerCase().trim();
    const isMarketer = deptName.includes('marketing') || desigName.includes('marketing');

    let leadSource = req.body.source || (isMarketer ? 'MARKETING' : 'Direct');
    const receivedDate = req.body.leadsReceivedDate ? new Date(req.body.leadsReceivedDate) : new Date();

    const newLead = new ClientLead({
      ...req.body,
      source: leadSource,
      leadsReceivedDate: receivedDate,
      createdBy: currentUserId
    });

    // Check if status is Confirm/Confirmed/Converted on creation
    let isCreatedConfirmed = false;
    if (isConfirmedLeadStatus(newLead.status)) {
      isCreatedConfirmed = true;
      newLead.status = 'Confirmed';
      newLead.convertedAt = newLead.convertedAt ? new Date(newLead.convertedAt) : new Date();
      const client = await syncLeadToClient(newLead, currentUserId, { isNewConfirmation: true });
      if (client) {
        newLead.convertedToClient = client._id;
      }
    }

    await newLead.save();

    const populated = await ClientLead.findById(newLead._id)
      .populate('assignedTo', 'name email employeeId designation role_id department')
      .populate('createdBy', 'name email')
      .populate('convertedToClient');

    if (populated && isCreatedConfirmed) {
      await syncLeadChangesToClientsAndWorkspace(populated, currentUserId, { isNewConfirmation: true });
    }

    return res.status(201).json({
      success: true,
      message: 'Client lead created successfully',
      data: populated
    });
  } catch (error) {
    console.error('Error in createClientLead:', error);
    next(error);
  }
};

/**
 * PUT /api/v1/client-leads/:id
 */
export const updateClientLead = async (req, res, next) => {
  try {
    const currentUserId = req.user?.id || req.user?._id;
    const existingLead = await ClientLead.findById(req.params.id);
    if (!existingLead) {
      return res.status(404).json({ success: false, message: 'Client lead not found' });
    }

    if (req.body.leadsReceivedDate) {
      req.body.leadsReceivedDate = new Date(req.body.leadsReceivedDate);
    }
    const newStatus = req.body.status;
    const wasAlreadyConfirmed = isConfirmedLeadStatus(existingLead.status);
    const isConfirming = newStatus !== undefined && isConfirmedLeadStatus(newStatus);
    const isNewConfirmation = isConfirming && (!wasAlreadyConfirmed || !existingLead.convertedAt);

    if (isConfirming) {
      req.body.status = 'Confirmed';
      if (isNewConfirmation) {
        req.body.convertedAt = req.body.convertedAt ? new Date(req.body.convertedAt) : new Date();
      }
      const mergedLeadData = { ...existingLead.toObject(), ...req.body };
      const client = await syncLeadToClient(mergedLeadData, currentUserId, { isNewConfirmation });
      if (client) {
        req.body.convertedToClient = client._id;
      }
    }

    const updatedLead = await ClientLead.findByIdAndUpdate(
      req.params.id,
      { $set: req.body },
      { new: true, runValidators: true }
    )
      .populate('assignedTo', 'name email employeeId designation role_id department')
      .populate('createdBy', 'name email')
      .populate('convertedToClient');

    if (updatedLead) {
      await syncLeadChangesToClientsAndWorkspace(updatedLead, currentUserId, { isNewConfirmation });
    }

    return res.status(200).json({
      success: true,
      message: isConfirming 
        ? 'Client lead confirmed and added to Clients Directory & Workspace!' 
        : 'Client lead updated successfully',
      data: updatedLead
    });
  } catch (error) {
    console.error('Error in updateClientLead:', error);
    next(error);
  }
};

/**
 * DELETE /api/v1/client-leads/:id
 */
export const deleteClientLead = async (req, res, next) => {
  try {
    const lead = await ClientLead.findByIdAndDelete(req.params.id);
    if (!lead) {
      return res.status(404).json({ success: false, message: 'Client lead not found' });
    }

    return res.status(200).json({
      success: true,
      message: 'Client lead deleted successfully'
    });
  } catch (error) {
    console.error('Error in deleteClientLead:', error);
    next(error);
  }
};

/**
 * POST /api/v1/client-leads/import
 */
export const importClientLeads = async (req, res, next) => {
  try {
    const { leads } = req.body;
    if (!Array.isArray(leads) || leads.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid or empty leads array' });
    }

    const currentUserId = req.user?.id || req.user?._id;
    const userObj = await User.findById(currentUserId).populate('departmentId designationId').lean();
    const deptName = String(userObj?.department || userObj?.departmentId?.name || '').toLowerCase().trim();
    const desigName = String(userObj?.designation || userObj?.designationId?.name || '').toLowerCase().trim();
    const isMarketer = deptName.includes('marketing') || desigName.includes('marketing');

    const formattedLeads = leads.map(l => ({
      leadName: l.leadName || l.name || 'Unnamed Lead',
      companyName: l.companyName || l.company || '',
      email: l.email || '',
      phone: l.phone || l.mobile || '',
      city: l.city || '',
      source: isMarketer ? 'MARKETING' : (l.source || 'MARKETING'),
      interestedService: l.interestedService || l.course || '',
      campaignName: l.campaignName || l.campaign || '',
      leadPlatform: l.leadPlatform || l.platform || '',
      status: l.status || 'New',
      priority: l.priority || 'Medium',
      clientMeetingFixed: l.clientMeetingFixed || 'Pending',
      clientOnboarding: l.clientOnboarding || 'Pending',
      remarks: l.remarks || '',
      createdBy: currentUserId
    }));

    const inserted = await ClientLead.insertMany(formattedLeads);

    // Auto-sync any imported confirmed leads to Client collection
    for (const lead of inserted) {
      if (isConfirmedLeadStatus(lead.status)) {
        lead.status = 'Confirmed';
        lead.convertedAt = lead.convertedAt || new Date();
        const client = await syncLeadToClient(lead, currentUserId, { isNewConfirmation: true });
        if (client) {
          lead.convertedToClient = client._id;
          await lead.save();
        }
      }
    }

    return res.status(201).json({
      success: true,
      message: `Successfully imported ${inserted.length} client leads`,
      data: inserted
    });
  } catch (error) {
    console.error('Error in importClientLeads:', error);
    next(error);
  }
};
