import {deleteExactLink, LinkDeletionIdentity} from '../../utils/linkDeletion';

/**
 * Strategy for deleting links from map text.
 * The common implementation is shared with the toolbar's LinkDeleter.
 */
export class LinkDeletionStrategy {
    public deleteLink(mapText: string, linkInfo: LinkDeletionIdentity): string {
        return deleteExactLink(mapText, linkInfo);
    }
}
